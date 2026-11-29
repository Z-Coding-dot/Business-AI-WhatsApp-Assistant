import { GeminiConfigError, getGeminiClient } from "../config/gemini";
import type { AiProvider, ProviderErrorInfo } from "./ai-provider";
import { describeProviderError } from "../utils/provider-errors";

/** Only stable Gemini models that advertise text generation are considered. */
function isUsableTextModel(name: string, actions: string[]): boolean {
  if (!name || !actions.some((action) => action.toLowerCase().endsWith("generatecontent"))) {
    return false;
  }

  if (!/gemini/i.test(name)) return false;
  if (/preview|experimental|(^|-)exp(-|$)|canary/i.test(name)) return false;

  return !/embedding|embed|image|imagen|tts|transcribe|audio|video|lyria|robotics|nano-banana|omni/i.test(
    name,
  );
}

/** Lower score means higher preference; ordering never replaces validation. */
function preferenceScore(name: string): number {
  const flash = /flash/i.test(name);
  const lite = /flash-lite/i.test(name);
  const alias = /latest/i.test(name);

  if (flash && !lite) return alias ? 1 : 0;
  if (flash && lite) return alias ? 3 : 2;
  return 4;
}

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";

  async listTextModels(): Promise<string[]> {
    const pager = await getGeminiClient().models.list();
    const candidates: string[] = [];

    for await (const model of pager) {
      const name = (model.name ?? "").replace(/^models\//, "");

      if (isUsableTextModel(name, model.supportedActions ?? [])) {
        candidates.push(name);
      }
    }

    return candidates.sort(
      (a, b) => preferenceScore(a) - preferenceScore(b) || a.localeCompare(b),
    );
  }

  async generateText(model: string, prompt: string): Promise<string> {
    // Pass the validated model through unchanged; no provider-side substitution.
    const response = await getGeminiClient().models.generateContent({
      model,
      contents: prompt,
    });

    const text = response.text?.trim() ?? "";

    // Log the model actually used, only after the generation call succeeded.
    console.info(`[ai] generateContent model=${model}`);
    return text;
  }

  describeError(error: unknown): ProviderErrorInfo {
    if (error instanceof GeminiConfigError) {
      return {
        kind: "NOT_CONFIGURED",
        message: "AI provider credentials are not configured.",
      };
    }

    return describeProviderError(error);
  }
}

export const geminiProvider = new GeminiProvider();
