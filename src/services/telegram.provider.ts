import {
  getTelegramBotToken,
  getTelegramOwnerChatId,
  isValidTelegramChatId,
  TelegramConfigError,
} from "../config/telegram";
import type {
  EscalationNotification,
  NotificationProvider,
  NotificationResult,
} from "./notification-provider";

const DEFAULT_TIMEOUT_MS = 5000;

export function formatEscalationMessage(notification: EscalationNotification): string {
  return [
    `New escalation: ${notification.escalationId}`,
    `Business: ${notification.businessName}`,
    `Customer: ${notification.customerIdentifier ?? "Not provided"}`,
    `Question: ${notification.question}`,
    `Time: ${notification.createdAt}`,
  ].join("\n");
}

export interface TelegramProviderOptions {
  /** Test/deployment overrides; production values come from the environment. */
  botToken?: string;
  ownerChatId?: string | number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class TelegramNotificationProvider implements NotificationProvider {
  readonly name = "telegram";

  constructor(private readonly options: TelegramProviderOptions = {}) {}

  async sendEscalation(notification: EscalationNotification): Promise<NotificationResult> {
    let token: string;
    let chatId: string;

    try {
      token = this.options.botToken ?? getTelegramBotToken();
      const rawChatId = this.options.ownerChatId ?? getTelegramOwnerChatId();

      if (!isValidTelegramChatId(rawChatId)) {
        return { ok: false, error: "Telegram owner chat ID is invalid." };
      }

      chatId = String(rawChatId).trim();
    } catch (error) {
      if (error instanceof TelegramConfigError) {
        return { ok: false, error: error.message };
      }

      return { ok: false, error: "Telegram notifications are unavailable." };
    }

    const fetchImpl = this.options.fetchImpl ?? fetch;
    const timeoutMs = this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    try {
      const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: formatEscalationMessage(notification),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        // Only the status code is logged; response bodies and URLs may contain secrets.
        console.error(
          `[telegram] send failed: status=${response.status} escalation=${notification.escalationId}`,
        );
        return { ok: false, error: `Telegram API returned HTTP ${response.status}.` };
      }

      console.info(`[telegram] notification sent: escalation=${notification.escalationId}`);
      return { ok: true };
    } catch {
      console.error("[telegram] send failed: request failed or timed out");
      return { ok: false, error: "Telegram request failed or timed out." };
    }
  }
}

export const telegramNotificationProvider = new TelegramNotificationProvider();
