import { getDatabase, type SqliteDatabase } from "../config/database";
import {
  findBusinessById,
  listFaqsByBusiness,
  listProductsByBusiness,
  type ProductRow,
} from "../database/repositories";

export interface EvidenceFact {
  label: string;
  value: string;
}

/** A structured, verifiable record sourced from the local database. */
export interface EvidenceRecord {
  source: "product" | "faq";
  id: string;
  businessId: string;
  facts: EvidenceFact[];
}

export type KnowledgeReason = "matched" | "no_evidence" | "business_not_found" | "empty_question";

export interface KnowledgeContext {
  businessId: string;
  normalizedQuestion: string;
  supported: boolean;
  reason: KnowledgeReason;
  evidence: EvidenceRecord[];
}

const STOP_WORDS = new Set([
  "a", "about", "and", "any", "are", "at", "can", "could", "do", "does", "for", "from",
  "get", "got", "have", "has", "how", "i", "in", "is", "it", "me", "much", "my", "of",
  "on", "or", "our", "please", "should", "some", "tell", "that", "the", "this", "to",
  "was", "we", "were", "what", "when", "where", "which", "who", "with", "would", "you",
  "your",
]);

/** Deterministic normalization; no external search or vector dependency. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  return normalized ? normalized.split(" ") : [];
}

function contentTokens(tokens: string[]): string[] {
  return tokens.filter((token) => !STOP_WORDS.has(token) && token.length > 1);
}

/** Whole-phrase token match; prevents partial matches such as "s25" inside "s250". */
function containsPhrase(haystack: string[], phrase: string[]): boolean {
  if (phrase.length === 0) return false;

  for (let index = 0; index + phrase.length <= haystack.length; index += 1) {
    if (phrase.every((token, offset) => haystack[index + offset] === token)) {
      return true;
    }
  }

  return false;
}

/** Conservative FAQ match: at least two meaningful shared terms, at most one extra term. */
function faqMatches(questionTokens: string[], faqTokens: string[]): boolean {
  const questionContent = contentTokens(questionTokens);
  const faqContent = contentTokens(faqTokens);

  if (faqContent.length < 2) return false;
  if (questionContent.length < faqContent.length) return false;
  if (questionContent.length > faqContent.length + 1) return false;

  return faqContent.every((token) => questionContent.includes(token));
}

function formatPrice(minorUnits: number, currency: string): string {
  return `${minorUnits} ${currency} cents (${(minorUnits / 100).toFixed(2)} ${currency})`;
}

function productEvidence(product: ProductRow, businessId: string): EvidenceRecord {
  return {
    source: "product",
    id: product.id,
    businessId,
    facts: [
      { label: "Name", value: product.name },
      { label: "Description", value: product.description },
      { label: "Price", value: formatPrice(product.price, product.currency) },
      { label: "Availability", value: product.availability },
    ],
  };
}

/** Products are always scoped to one business by the repository query. */
export function getBusinessProducts(
  businessId: string,
  db: SqliteDatabase = getDatabase(),
): ProductRow[] {
  return listProductsByBusiness(db, businessId);
}

/** Returns only FAQs that can be reliably linked to the question. */
export function getRelevantFaqs(
  question: string,
  businessId: string,
  db: SqliteDatabase = getDatabase(),
): EvidenceRecord[] {
  const questionTokens = tokenize(question);

  return listFaqsByBusiness(db, businessId)
    .filter((faq) => faqMatches(questionTokens, tokenize(faq.question)))
    .map((faq) => ({
      source: "faq" as const,
      id: faq.id,
      businessId,
      facts: [
        { label: "Question", value: faq.question },
        { label: "Answer", value: faq.answer },
      ],
    }));
}

/** Builds the complete evidence set for a question within a single business. */
export function buildKnowledgeContext(
  question: string,
  businessId: string,
  db: SqliteDatabase = getDatabase(),
): KnowledgeContext {
  const normalizedQuestion = normalizeText(question);

  if (!normalizedQuestion) {
    return {
      businessId,
      normalizedQuestion,
      supported: false,
      reason: "empty_question",
      evidence: [],
    };
  }

  // Never read products or FAQs when the business itself is unknown.
  if (!findBusinessById(db, businessId)) {
    return {
      businessId,
      normalizedQuestion,
      supported: false,
      reason: "business_not_found",
      evidence: [],
    };
  }

  const questionTokens = tokenize(normalizedQuestion);
  const evidence: EvidenceRecord[] = [];

  for (const product of getBusinessProducts(businessId, db)) {
    if (containsPhrase(questionTokens, tokenize(product.name))) {
      evidence.push(productEvidence(product, businessId));
    }
  }

  evidence.push(...getRelevantFaqs(normalizedQuestion, businessId, db));

  return {
    businessId,
    normalizedQuestion,
    supported: evidence.length > 0,
    reason: evidence.length > 0 ? "matched" : "no_evidence",
    evidence,
  };
}
