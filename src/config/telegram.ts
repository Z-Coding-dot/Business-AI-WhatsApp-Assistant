export class TelegramConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TelegramConfigError";
  }
}

/** Telegram chat ids are integers (negative for group chats). */
export function isValidTelegramChatId(value: string | number): boolean {
  const text = String(value).trim();
  return /^-?\d{1,16}$/.test(text) && Number.isSafeInteger(Number(text));
}

/** Reads the token from the environment only; never logs or returns it in API responses. */
export function getTelegramBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (!token) {
    throw new TelegramConfigError(
      "Telegram notifications are not configured. Set TELEGRAM_BOT_TOKEN in the environment.",
    );
  }

  return token;
}

export function getTelegramOwnerChatId(): string {
  const chatId = process.env.TELEGRAM_OWNER_CHAT_ID?.trim();

  if (!chatId) {
    throw new TelegramConfigError(
      "Telegram notifications are not configured. Set TELEGRAM_OWNER_CHAT_ID in the environment.",
    );
  }

  if (!isValidTelegramChatId(chatId)) {
    throw new TelegramConfigError(
      "TELEGRAM_OWNER_CHAT_ID is invalid. Expected a numeric Telegram chat ID.",
    );
  }

  return chatId;
}

/** Defensive redaction for any diagnostic text that might contain a token. */
export function redactTelegramSecrets(value: string): string {
  let text = value;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (token) {
    text = text.split(token).join("[REDACTED]");
  }

  return text.slice(0, 200);
}
