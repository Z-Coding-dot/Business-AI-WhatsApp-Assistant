import { createHash, randomUUID } from "node:crypto";
import { getDatabase, type SqliteDatabase } from "../config/database";
import {
  findEscalationById,
  insertEscalation,
  listEscalationsByBusiness,
  resolveEscalation,
  type EscalationRow,
} from "../database/repositories";

export interface CreateEscalationInput {
  businessId: string;
  question: string;
  customerIdentifier?: string | null;
  /** Optional idempotency key supplied by the caller (body or request header). */
  requestId?: string | null;
  now?: () => string;
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function normalizeRequestId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return REQUEST_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

function normalizeCustomerIdentifier(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 200);
  return trimmed || null;
}

/** Deterministic id keeps repeated requests from producing duplicate rows. */
function buildEscalationId(businessId: string, requestId?: string): string {
  if (!requestId) return `esc_${randomUUID()}`;

  const digest = createHash("sha256").update(`${businessId}\u0000${requestId}`).digest("hex");
  return `esc_${digest}`;
}

/**
 * Records an escalation. This module has no knowledge of Telegram or any other
 * notification provider; delivery is handled separately.
 */
export function createEscalation(
  input: CreateEscalationInput,
  db: SqliteDatabase = getDatabase(),
): EscalationRow {
  const question = input.question.trim();

  if (!question) {
    throw new Error("Escalation question must not be empty.");
  }

  const createdAt = (input.now ?? (() => new Date().toISOString()))();
  const id = buildEscalationId(input.businessId, normalizeRequestId(input.requestId));

  insertEscalation(db, {
    id,
    business_id: input.businessId,
    customer_identifier: normalizeCustomerIdentifier(input.customerIdentifier),
    question,
    created_at: createdAt,
  });

  const record = findEscalationById(db, id, input.businessId);

  if (!record) {
    throw new Error("Unable to read the escalation after insertion.");
  }

  return record;
}

export function listBusinessEscalations(
  businessId: string,
  db: SqliteDatabase = getDatabase(),
): EscalationRow[] {
  return listEscalationsByBusiness(db, businessId);
}

export function markEscalationResolved(
  id: string,
  businessId: string,
  db: SqliteDatabase = getDatabase(),
  now: () => string = () => new Date().toISOString(),
): boolean {
  return resolveEscalation(db, id, businessId, now());
}
