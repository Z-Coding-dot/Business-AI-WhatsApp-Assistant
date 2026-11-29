import type { ProviderErrorInfo, ProviderErrorKind } from "../services/ai-provider";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readStatus(value: unknown): number | undefined {
  const record = asRecord(value);
  if (!record) return undefined;

  const direct = record.status ?? record.statusCode;
  if (typeof direct === "number") return direct;

  const response = asRecord(record.response);
  return typeof response?.status === "number" ? response.status : undefined;
}

function parseEmbeddedPayload(message: string): ProviderErrorInfo | undefined {
  if (!message.trimStart().startsWith("{")) return undefined;

  try {
    const parsed = JSON.parse(message) as {
      error?: { code?: number; message?: string; status?: string };
    };
    const inner = parsed.error;
    if (!inner) return undefined;

    return {
      kind: "UNKNOWN",
      status: typeof inner.code === "number" ? inner.code : undefined,
      code: readString(inner.status),
      message: readString(inner.message) ?? message,
    };
  } catch {
    return undefined;
  }
}

function classify(text: string, status?: number): ProviderErrorKind {
  if (
    /api[_\s-]?key[_\s-]?(invalid|not valid|missing)|invalid[_\s-]?api[_\s-]?key|api_key_invalid|unauthenticated|\b401\b/.test(
      text,
    )
  ) {
    return "INVALID_KEY";
  }

  if (
    status === 403 ||
    /permission_denied|forbidden|access denied|not permitted|does not have permission/.test(text)
  ) {
    return "PERMISSION";
  }

  if (
    status === 429 ||
    /resource_exhausted|quota|rate[_\s-]?limit|too many requests/.test(text)
  ) {
    return "QUOTA";
  }

  if (
    /enotfound|econnreset|etimedout|econnaborted|eai_again|fetch failed|network|socket hang up|dns resolution/.test(
      text,
    )
  ) {
    return "NETWORK";
  }

  if (
    status === 404 ||
    /not_found|unknown model|unsupported model|invalid model|model .*not found|does not exist/.test(
      text,
    )
  ) {
    return "UNSUPPORTED_MODEL";
  }

  if (/failed_precondition|location is not supported|region is not supported/.test(text)) {
    return "PRECONDITION";
  }

  return "UNKNOWN";
}

/** Extracts safe diagnostic fields without traversing headers or credentials. */
export function describeProviderError(error: unknown): ProviderErrorInfo {
  const top = asRecord(error);
  const cause = asRecord(top?.cause);
  const nested = asRecord(top?.error);

  let status = readStatus(error);
  let code = readString(top?.code) ?? readString(top?.status) ?? readString(nested?.status);
  let message =
    readString(top?.message) ??
    (error instanceof Error ? error.message : String(error ?? "Unknown provider error"));

  const payload = parseEmbeddedPayload(message);
  if (payload) {
    status ??= payload.status;
    code ??= payload.code;
    message = payload.message;
  }

  const text = [message, code ?? "", readString(top?.name) ?? "", readString(cause?.message) ?? ""]
    .join(" ")
    .toLowerCase();

  return { kind: classify(text, status), status, code, message };
}

/** Removes credentials from anything written to server logs. */
export function sanitizeForLog(value: string): string {
  let text = value;
  const configuredKey = process.env.GEMINI_API_KEY?.trim();

  if (configuredKey) {
    text = text.split(configuredKey).join("[REDACTED]");
  }

  text = text.replace(/AIza[0-9A-Za-z_-]{16,}/g, "[REDACTED]");
  text = text.replace(/(Bearer\s+)[^\s"']+/gi, "$1[REDACTED]");

  return text.length > 500 ? `${text.slice(0, 500)}...` : text;
}

/** Server-side only: sanitized fields, never a stack trace or provider internals. */
export function logProviderError(context: string, info: ProviderErrorInfo): void {
  const statusPart = info.status === undefined ? "" : ` status=${info.status}`;
  const codePart = info.code ? ` code=${info.code}` : "";

  console.error(
    `[ai] ${context}: kind=${info.kind}${statusPart}${codePart} message=${sanitizeForLog(info.message)}`,
  );
}
