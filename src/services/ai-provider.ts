/** Shared contract for AI providers. Gemini-specific code lives in its own module. */
export interface AiProvider {
  readonly name: string;

  /** Model names advertised as supporting text generation, in preference order. */
  listTextModels(): Promise<string[]>;

  /** Generates text using an explicitly named model. */
  generateText(model: string, prompt: string): Promise<string>;

  /** Converts provider-specific errors into shared diagnostic information. */
  describeError(error: unknown): ProviderErrorInfo;
}

export type ProviderErrorKind =
  | "NOT_CONFIGURED"
  | "INVALID_KEY"
  | "PERMISSION"
  | "QUOTA"
  | "NETWORK"
  | "UNSUPPORTED_MODEL"
  | "PRECONDITION"
  | "EMPTY_RESPONSE"
  | "UNKNOWN";

export interface ProviderErrorInfo {
  kind: ProviderErrorKind;
  status?: number;
  code?: string;
  message: string;
}
