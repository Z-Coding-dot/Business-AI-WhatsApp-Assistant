import type { AiProvider, ProviderErrorInfo } from "./ai-provider";
import { logProviderError } from "../utils/provider-errors";

export type SelectionPhase = "discovery" | "validation";

/** A model is only cached after a real generation call succeeds. */
export class ModelSelectionError extends Error {
  constructor(
    readonly phase: SelectionPhase,
    readonly info: ProviderErrorInfo,
  ) {
    super("No usable AI model is available.");
    this.name = "ModelSelectionError";
  }
}

export interface ValidatedSelection {
  model: string;
  answer: string;
}

interface CachedSelection {
  provider: string;
  model: string;
}

let cached: CachedSelection | undefined;
let inFlight: Promise<ValidatedSelection> | undefined;
let inFlightProvider: string | undefined;

function isModelOnlyError(info: ProviderErrorInfo): boolean {
  return info.kind === "UNSUPPORTED_MODEL";
}

function emptyResponseInfo(): ProviderErrorInfo {
  return { kind: "EMPTY_RESPONSE", message: "Provider returned an empty response." };
}

function logSelectionFailure(context: string, info: ProviderErrorInfo): void {
  const label = info.kind === "PRECONDITION" ? `${context} (regional restriction)` : context;
  logProviderError(label, info);
}

async function discoverAndValidate(
  provider: AiProvider,
  prompt: string,
): Promise<ValidatedSelection> {
  let candidates: string[];

  try {
    candidates = await provider.listTextModels();
  } catch (error) {
    const info = provider.describeError(error);
    logSelectionFailure("model discovery", info);
    throw new ModelSelectionError("discovery", info);
  }

  if (candidates.length === 0) {
    const info: ProviderErrorInfo = {
      kind: "UNKNOWN",
      message: "No compatible text-generation models were advertised.",
    };
    logSelectionFailure("model discovery", info);
    throw new ModelSelectionError("discovery", info);
  }

  let lastModelError: ProviderErrorInfo | undefined;

  for (const model of candidates) {
    let answer: string;

    try {
      answer = await provider.generateText(model, prompt);
    } catch (error) {
      const info = provider.describeError(error);

      // Only a genuine model error justifies trying another model.
      if (isModelOnlyError(info)) {
        lastModelError = info;
        logProviderError(`model unavailable: ${model}`, info);
        continue;
      }

      logSelectionFailure("text generation", info);
      throw new ModelSelectionError("validation", info);
    }

    if (!answer) {
      const info = emptyResponseInfo();
      logProviderError(`model returned empty response: ${model}`, info);
      throw new ModelSelectionError("validation", info);
    }

    cached = { provider: provider.name, model };
    console.info(`[ai] validated model for generation: ${model}`);
    return { model, answer };
  }

  const info: ProviderErrorInfo =
    lastModelError ?? { kind: "UNKNOWN", message: "No advertised model was validated." };
  throw new ModelSelectionError("validation", info);
}

/** Returns a cached, already-validated model or discovers and validates a new one. */
export async function getValidatedModel(
  provider: AiProvider,
  prompt: string,
): Promise<ValidatedSelection> {
  if (cached?.provider === provider.name) {
    const model = cached.model;

    try {
      const answer = await provider.generateText(model, prompt);

      if (!answer) {
        const info = emptyResponseInfo();
        logProviderError(`cached model returned empty response: ${model}`, info);
        throw new ModelSelectionError("validation", info);
      }

      return { model, answer };
    } catch (error) {
      if (error instanceof ModelSelectionError) {
        throw error;
      }

      const info = provider.describeError(error);

      // Regional, quota, permission and network failures are never retried with another model.
      if (!isModelOnlyError(info)) {
        logSelectionFailure("text generation with cached model", info);
        throw new ModelSelectionError("validation", info);
      }

      logProviderError(`cached model unavailable: ${model}`, info);
      cached = undefined;
    }
  }

  if (!inFlight || inFlightProvider !== provider.name) {
    inFlightProvider = provider.name;
    inFlight = discoverAndValidate(provider, prompt).finally(() => {
      inFlight = undefined;
      inFlightProvider = undefined;
    });
  }

  return inFlight;
}
