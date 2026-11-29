import { GoogleGenAI } from "@google/genai";

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

let cachedClient: GoogleGenAI | undefined;
let cachedApiKey: string | undefined;

/** Reads the API key from the environment; never hardcodes or logs it. */
export function getGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY is missing or empty. Set it in the environment before using the AI service.",
    );
  }

  return apiKey;
}

/** Lazily initializes the SDK so health checks work without AI credentials. */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}
