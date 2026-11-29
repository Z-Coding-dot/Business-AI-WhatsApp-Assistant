import type { AiProvider, ProviderErrorInfo } from "./ai-provider";
import { geminiProvider } from "./gemini.provider";
import { getValidatedModel, ModelSelectionError, type SelectionPhase } from "./model.service";
import { logProviderError, sanitizeForLog } from "../utils/provider-errors";

export type AiErrorCode =
  | "INVALID_PROMPT"
  | "NOT_CONFIGURED"
  | "EMPTY_RESPONSE"
  | "PROVIDER_ERROR"
  | "DISCOVERY_FAILED";

const GENERIC_ERROR = "Unable to generate a response from the AI provider.";

/** Error with a client-safe message; provider details are never forwarded. */
export class AiServiceError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AiServiceError";
  }
}

function toAiError(info: ProviderErrorInfo, phase: SelectionPhase): AiServiceError {
  if (info.kind === "NOT_CONFIGURED") {
    return new AiServiceError(
      "NOT_CONFIGURED",
      "AI service is not configured. Set GEMINI_API_KEY in the environment.",
    );
  }

  if (info.kind === "EMPTY_RESPONSE") {
    return new AiServiceError(
      "EMPTY_RESPONSE",
      "The AI provider returned an empty response. Please try again.",
    );
  }

  if (phase === "discovery") {
    return new AiServiceError("DISCOVERY_FAILED", GENERIC_ERROR);
  }

  return new AiServiceError("PROVIDER_ERROR", GENERIC_ERROR);
}

/** Provider-agnostic entry point; additional providers can be passed in later. */
export async function generateResponseWithProvider(
  provider: AiProvider,
  prompt: string,
): Promise<string> {
  const text = prompt.trim();

  if (!text) {
    throw new AiServiceError("INVALID_PROMPT", "Prompt must not be empty.");
  }

  try {
    const selection = await getValidatedModel(provider, text);
    return selection.answer;
  } catch (error) {
    if (error instanceof AiServiceError) {
      throw error;
    }

    if (error instanceof ModelSelectionError) {
      throw toAiError(error.info, error.phase);
    }

    const info = provider.describeError(error);
    logProviderError("unexpected failure", {
      ...info,
      message: sanitizeForLog(info.message),
    });
    throw toAiError(info, "validation");
  }
}

export async function generateResponse(prompt: string): Promise<string> {
  return generateResponseWithProvider(geminiProvider, prompt);
}
