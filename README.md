# Business AI WhatsApp Assistant

Node.js/TypeScript foundation for a WhatsApp-based business assistant. The service
exposes an Express HTTP API with Gemini-backed answers grounded in a local SQLite
knowledge base. Questions that cannot be answered from verified facts are escalated
to the owner via Telegram. WhatsApp integration is not implemented yet.

## Requirements

- Node.js (ES2022 compatible, native `fetch` available)
- npm
- A Telegram bot for owner notifications (optional for local development)

## Setup

```bash
npm install
cp .env.example .env   # Windows: copy .env.example .env
npm run db:seed        # inserts the demo business, products and FAQ
```

Set `GEMINI_API_KEY` in `.env` to enable AI generation. The health check,
unsupported-question fallback and escalation recording work without it.

### Telegram owner notifications

1. Create a bot with [@BotFather](https://t.me/BotFather) and put its token in
   `.env` as `TELEGRAM_BOT_TOKEN`.
2. From the owner's Telegram account, send `/start` to the bot.
3. Run `npm run telegram:setup`. It prints the chat ID only — never the bot token.
4. Copy that numeric ID into `.env` as `TELEGRAM_OWNER_CHAT_ID` and restart the app.

If either value is missing or the chat ID is not numeric, notifications are marked
`failed` but the escalation is still stored. No credentials are returned by the API.

## Scripts

| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `tsx watch src/server.ts` | Run with hot reload |
| `npm run build` | `tsc && node scripts/copy-assets.js` | Compile and copy SQL assets to `dist/` |
| `npm start` | `node dist/server.js` | Run the compiled server |
| `npm run typecheck` | `tsc --noEmit` | Type-check without emitting files |
| `npm test` | `tsx --test tests/knowledge.test.ts tests/escalation.test.ts` | Run the test suite |
| `npm run db:seed` | `tsx src/scripts/seed.ts` | Seed idempotent demo data |
| `npm run telegram:setup` | `tsx src/scripts/telegram-setup.ts` | Find the owner's chat ID after `/start` |

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | `{ "status": "ok" }` |
| `POST` | `/api/ai/test` | Raw Gemini test: `{ "question": "..." }` |
| `POST` | `/api/knowledge/answer` | Grounded answer or owner escalation |

Request body for `/api/knowledge/answer`:

```json
{ "question": "How much is Samsung Galaxy S25?", "customerIdentifier": "customer-42", "requestId": "msg-123" }
```

`customerIdentifier` and `requestId` are optional. `requestId` (also accepted as
an `X-Request-Id` header) is an idempotency key: retrying the same request cannot
create a duplicate escalation.

Supported response:

```json
{ "success": true, "status": "answered", "answer": "...", "needsOwner": false }
```

Unsupported response:

```json
{ "success": true, "status": "needs_owner", "answer": "The business owner will help you with this question.", "needsOwner": true }
```

When no verified product or FAQ evidence matches, Gemini is not called. An
`escalations` row is created with `status = pending` and delivery is attempted;
the API response is unchanged whether delivery succeeds or fails.

## Structure

```
src/
  config/      # Environment, Gemini, Telegram and database configuration
  database/    # schema.sql, seed data and repository queries
  routes/      # Express routers for AI and knowledge endpoints
  services/    # AI, model selection, knowledge, escalation and notification logic
  middleware/  # Body validation, JSON errors and 404 handling
  utils/       # Provider error classification and redaction helpers
  scripts/     # CLI seed and Telegram chat-id setup scripts
  app.ts       # Express app initialization
  server.ts    # HTTP server entry point
tests/         # Node's built-in test runner (no extra framework)
```
