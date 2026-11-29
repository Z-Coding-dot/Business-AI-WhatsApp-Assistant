import { getDatabase, type SqliteDatabase } from "../config/database";
import { redactTelegramSecrets } from "../config/telegram";
import {
  findBusinessById,
  markEscalationNotification,
  type EscalationRow,
  type NotificationStatus,
} from "../database/repositories";
import type { NotificationProvider } from "./notification-provider";
import { telegramNotificationProvider } from "./telegram.provider";

export interface NotificationOutcome {
  status: NotificationStatus;
  error?: string;
}

export interface NotifyEscalationOptions {
  provider?: NotificationProvider;
  db?: SqliteDatabase;
  now?: () => string;
}

function safeError(message: string): string {
  return redactTelegramSecrets(message) || "Notification failed.";
}

/** Records a failed delivery without touching the escalation itself. */
function fail(
  db: SqliteDatabase,
  escalation: EscalationRow,
  message: string,
): NotificationOutcome {
  markEscalationNotification(db, escalation.id, escalation.business_id, "failed", null);
  return { status: "failed", error: safeError(message) };
}

/**
 * Attempts delivery and records the outcome in SQLite. Delivery failures never
 * throw and never remove the escalation row.
 */
export async function notifyEscalation(
  escalation: EscalationRow,
  options: NotifyEscalationOptions = {},
): Promise<NotificationOutcome> {
  const db = options.db ?? getDatabase();
  const provider = options.provider ?? telegramNotificationProvider;
  const now = options.now ?? (() => new Date().toISOString());

  const business = findBusinessById(db, escalation.business_id);

  if (!business) {
    return fail(db, escalation, "Business not found for escalation.");
  }

  let result;

  try {
    result = await provider.sendEscalation({
      escalationId: escalation.id,
      businessId: escalation.business_id,
      businessName: business.name,
      customerIdentifier: escalation.customer_identifier,
      question: escalation.question,
      createdAt: escalation.created_at,
    });
  } catch {
    return fail(db, escalation, "Notification provider failed unexpectedly.");
  }

  if (!result.ok) {
    return fail(db, escalation, result.error ?? "Notification failed.");
  }

  markEscalationNotification(
    db,
    escalation.id,
    escalation.business_id,
    "sent",
    now(),
  );

  return { status: "sent" };
}
