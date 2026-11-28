# Business AI WhatsApp Assistant

  MVP foundation for a Node.js service that will eventually power a WhatsApp-based
  business assistant. At this stage the project only provides a minimal Express
  HTTP server with a health check.

## Status

Implemented:

- Express application with `GET /health`
- TypeScript CommonJS build setup
- Environment configuration via `.env`

Not implemented yet (intentionally):

- WhatsApp integration
- Gemini AI responses
- Authentication
- Database / SQLite layer
- Business features

## Requirements

- Node.js (ES2022 compatible)
- npm

## Setup

```bash
npm install
cp .env.example .env   # Windows: copy .env.example .env
```

Set `GEMINI_API_KEY` in `.env` when the AI layer is added. It is unused today.

## Scripts

| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `tsx watch src/server.ts` | Run with hot reload |
| `npm run build` | `tsc` | Compile TypeScript to `dist/` |
| `npm start` | `node dist/server.js` | Run the compiled server |
| `npm run typecheck` | `tsc --noEmit` | Type-check without emitting files |

## API

| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `{ "status": "ok" }` |

## Structure

```
src/
  config/      # Configuration (to be added)
  routes/      # Route definitions (to be added)
  services/    # Business services (to be added)
  middleware/  # Express middleware (to be added)
  database/    # Database layer (to be added)
  utils/       # Shared helpers (to be added)
  app.ts       # Express app initialization
  server.ts    # HTTP server entry point
docs/          # Project documentation
```
