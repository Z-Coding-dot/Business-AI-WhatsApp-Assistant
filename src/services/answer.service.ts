import { getDatabase, type SqliteDatabase } from "../config/database";
import { AiServiceError, generateResponse } from "./ai.service";
import { buildKnowledgeContext, type EvidenceRecord } from "./knowledge.service";

export const OWNER_ASSISTANCE_MESSAGE = "The business owner will help you with this question.";

export interface AnswerResult {
  status: "answered" | "needs_owner";
  answer: string;
  needsOwner: boolean;
}

export type TextGenerator = (prompt: string) => Promise<string>;

export interface AnswerOptions {
  /** Defaults to the existing Gemini-backed AI service. */
  generate?: TextGenerator;
  /** Defaults to the shared application database. */
  db?: SqliteDatabase;
}

/** Builds a prompt containing only verified local facts plus the customer's question. */
export function buildGroundedPrompt(question: string, evidence: EvidenceRecord[]): string {
  const lines: string[] = [];

  for (const record of evidence) {
    const tag = `${record.source}:${record.id}`;
    lines.push(`- [${tag}]`);
    for (const fact of record.facts) {
      lines.push(`  ${fact.label}: ${fact.value}`);
    }
  }

  return [
    "You answer customer questions for one business.",
    "Use ONLY the verified facts below. Do not invent, infer, or assume any price, stock level, opening hours, policy, or product detail that is not listed.",
    `If the verified facts do not contain the answer, reply exactly: ${OWNER_ASSISTANCE_MESSAGE}`,
    "Keep the answer short and factual.",
    "",
    "VERIFIED BUSINESS FACTS:",
    ...lines,
    "",
    `CUSTOMER QUESTION: ${question.trim()}`,
  ].join("\n");
}

function needsOwner(): AnswerResult {
  return { status: "needs_owner", answer: OWNER_ASSISTANCE_MESSAGE, needsOwner: true };
}

/**
 * Grounded answering: insufficient evidence returns needs_owner WITHOUT calling the AI provider.
 * The existing automatic model selection is used unchanged for supported questions.
 */
export async function answerCustomerQuestion(
  question: string,
  businessId: string,
  options: AnswerOptions = {},
): Promise<AnswerResult> {
  const generate = options.generate ?? generateResponse;
  const db = options.db ?? getDatabase();

  const knowledge = buildKnowledgeContext(question, businessId, db);
  if (!knowledge.supported || knowledge.evidence.length === 0) {
    return needsOwner();
  }

  const prompt = buildGroundedPrompt(question, knowledge.evidence);
  const answer = (await generate(prompt)).trim();

  if (!answer) {
    throw new AiServiceError(
      "EMPTY_RESPONSE",
      "The AI provider returned an empty response. Please try again.",
    );
  }

  // If the model reports it cannot answer from the supplied facts, stay conservative.
  if (answer.toLowerCase().includes(OWNER_ASSISTANCE_MESSAGE.toLowerCase())) {
    return needsOwner();
  }

  return { status: "answered", answer, needsOwner: false };
}
