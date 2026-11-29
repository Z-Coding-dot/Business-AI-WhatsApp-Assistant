import type { SqliteDatabase } from "../config/database";

export interface BusinessRow {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
}

export interface ProductRow {
  id: string;
  business_id: string;
  name: string;
  description: string;
  /** Minor currency units (for example, USD cents). */
  price: number;
  currency: string;
  availability: string;
  created_at: string;
}

export interface FaqRow {
  id: string;
  business_id: string;
  question: string;
  answer: string;
  created_at: string;
}

export function findBusinessById(db: SqliteDatabase, id: string): BusinessRow | undefined {
  return db
    .prepare<[string], BusinessRow>(
      "SELECT id, name, description, status, created_at FROM businesses WHERE id = ?",
    )
    .get(id);
}

/** Only ever returns rows for the requested business. */
export function listProductsByBusiness(db: SqliteDatabase, businessId: string): ProductRow[] {
  return db
    .prepare<[string], ProductRow>(
      `SELECT id, business_id, name, description, price, currency, availability, created_at
       FROM products WHERE business_id = ? ORDER BY name`,
    )
    .all(businessId)
    .filter((row) => row.business_id === businessId);
}

/** Only ever returns rows for the requested business. */
export function listFaqsByBusiness(db: SqliteDatabase, businessId: string): FaqRow[] {
  return db
    .prepare<[string], FaqRow>(
      `SELECT id, business_id, question, answer, created_at
       FROM faqs WHERE business_id = ? ORDER BY question`,
    )
    .all(businessId)
    .filter((row) => row.business_id === businessId);
}

export type EscalationStatus = "pending" | "resolved";
export type NotificationStatus = "pending" | "sent" | "failed";

export interface EscalationRow {
  id: string;
  business_id: string;
  customer_identifier: string | null;
  question: string;
  status: EscalationStatus;
  notification_status: NotificationStatus;
  created_at: string;
  notified_at: string | null;
  resolved_at: string | null;
}

export interface NewEscalationRow {
  id: string;
  business_id: string;
  customer_identifier: string | null;
  question: string;
  created_at: string;
}

/** Idempotent by id: a repeated request cannot create a second escalation. */
export function insertEscalation(db: SqliteDatabase, row: NewEscalationRow): void {
  db.prepare(
    `INSERT INTO escalations
       (id, business_id, customer_identifier, question, status, notification_status, created_at)
     VALUES
       (@id, @business_id, @customer_identifier, @question, @status, @notification_status, @created_at)
     ON CONFLICT(id) DO NOTHING`,
  ).run({ ...row, status: "pending", notification_status: "pending" });
}

/** Reads are scoped to the business so one tenant can never see another's escalations. */
export function findEscalationById(
  db: SqliteDatabase,
  id: string,
  businessId: string,
): EscalationRow | undefined {
  return db
    .prepare<[string, string], EscalationRow>(
      `SELECT id, business_id, customer_identifier, question, status,
              notification_status, created_at, notified_at, resolved_at
       FROM escalations WHERE id = ? AND business_id = ?`,
    )
    .get(id, businessId);
}

export function listEscalationsByBusiness(
  db: SqliteDatabase,
  businessId: string,
): EscalationRow[] {
  return db
    .prepare<[string], EscalationRow>(
      `SELECT id, business_id, customer_identifier, question, status,
              notification_status, created_at, notified_at, resolved_at
       FROM escalations WHERE business_id = ? ORDER BY created_at DESC`,
    )
    .all(businessId)
    .filter((row) => row.business_id === businessId);
}

/** Updates are scoped to the business as well as the escalation id. */
export function markEscalationNotification(
  db: SqliteDatabase,
  id: string,
  businessId: string,
  status: Exclude<NotificationStatus, "pending">,
  notifiedAt: string | null,
): boolean {
  return (
    db
      .prepare(
        `UPDATE escalations SET notification_status = ?, notified_at = ?
         WHERE id = ? AND business_id = ?`,
      )
      .run(status, notifiedAt, id, businessId).changes > 0
  );
}

export function resolveEscalation(
  db: SqliteDatabase,
  id: string,
  businessId: string,
  resolvedAt: string,
): boolean {
  return (
    db
      .prepare(
        `UPDATE escalations SET status = 'resolved', resolved_at = ?
         WHERE id = ? AND business_id = ? AND status = 'pending'`,
      )
      .run(resolvedAt, id, businessId).changes > 0
  );
}
