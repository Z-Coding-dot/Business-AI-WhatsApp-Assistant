import "dotenv/config";
import { getTelegramBotToken, isValidTelegramChatId } from "../config/telegram";

const POLL_SECONDS = 10;
const MAX_ATTEMPTS = 3;

interface TelegramMessage {
  chat?: { id?: number };
  text?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
}

interface PollResult {
  startChatId?: number;
  nextOffset?: number;
}

/** Never logs the request URL: it contains the bot token. */
async function pollForStart(token: string, offset?: number): Promise<PollResult> {
  const params = new URLSearchParams({ timeout: String(POLL_SECONDS) });
  if (offset !== undefined) {
    params.set("offset", String(offset));
  }

  const response = await fetch(
    `https://api.telegram.org/bot${token}/getUpdates?${params.toString()}`,
    {
      method: "GET",
      signal: AbortSignal.timeout((POLL_SECONDS + 5) * 1000),
    },
  );

  if (!response.ok) {
    throw new Error(`Telegram API returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as { ok?: boolean; result?: TelegramUpdate[] };

  if (!payload.ok || !Array.isArray(payload.result)) {
    throw new Error("Unexpected Telegram response.");
  }

  const updates = payload.result;
  const nextOffset = updates.length
    ? Math.max(...updates.map((update) => update.update_id)) + 1
    : offset;

  for (const update of updates) {
    const message = update.message ?? update.edited_message;
    const text = message?.text?.trim() ?? "";

    if (/^\/start(?:@\S+)?(?:\s|$)/.test(text)) {
      const chatId = message?.chat?.id;

      if (chatId !== undefined && isValidTelegramChatId(chatId)) {
        return { startChatId: chatId, nextOffset };
      }
    }
  }

  return { nextOffset };
}

async function main(): Promise<void> {
  let token: string;

  try {
    token = getTelegramBotToken();
  } catch {
    console.error("[telegram:setup] TELEGRAM_BOT_TOKEN is missing. Add it to .env first.");
    process.exitCode = 1;
    return;
  }

  let offset: number | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const { startChatId, nextOffset } = await pollForStart(token, offset);
      offset = nextOffset;

      if (startChatId !== undefined) {
        console.log("[telegram:setup] Found the owner chat. Add this line to .env:");
        console.log(`TELEGRAM_OWNER_CHAT_ID=${startChatId}`);
        return;
      }

      if (attempt < MAX_ATTEMPTS) {
        console.log(`[telegram:setup] Waiting for /start (${attempt}/${MAX_ATTEMPTS})...`);
      }
    } catch {
      console.error(
        "[telegram:setup] Could not read Telegram updates. Check the bot token and network connection.",
      );
      process.exitCode = 1;
      return;
    }
  }

  console.error(
    "[telegram:setup] No /start message found. Send /start to the bot, then run this command again.",
  );
  process.exitCode = 1;
}

void main();
