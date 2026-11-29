/** Provider-neutral notification contract; escalation logic never depends on Telegram. */
export interface EscalationNotification {
  escalationId: string;
  businessId: string;
  businessName: string;
  customerIdentifier: string | null;
  question: string;
  createdAt: string;
}

/** Error messages here must be safe to surface in server logs; never include credentials. */
export interface NotificationResult {
  ok: boolean;
  error?: string;
}

export interface NotificationProvider {
  readonly name: string;
  sendEscalation(notification: EscalationNotification): Promise<NotificationResult>;
}
