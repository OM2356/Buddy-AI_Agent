# Buddy Elder AI

An accessible, multilingual AI companion, scam-protection shield, daily wellness check-in, digital safety lesson hub, medication/appointment reminder manager, and caregiver portal built for older adults and their families.

## Architecture Overview

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (`src/`) using a custom History API `WebRouter` (`src/lib/router.tsx`) and a single same-origin API client (`src/lib/api.ts`).
- **Backend API**: Express TypeScript router (`server/app.ts`) mounted both in local/Cloud Run/Railway mode (`server.ts`) and as a single Vercel serverless function (`api/index.ts` -> `server/vercel-handler.ts`).
- **Database**: PostgreSQL via `DATABASE_URL` (`server/pg-db.ts` + `migrations/001_initial.sql` + `server/pg-schema.ts`) with automatic local Node 22 `node:sqlite` fallback (`server/sqlite-db.ts`) in development when `DATABASE_URL` is unset. In production (`NODE_ENV=production` or `VERCEL=1`), missing `DATABASE_URL` fails closed with JSON `503 DATABASE_NOT_PERSISTENT`.
- **AI Engine**: Server-side `@google/genai` SDK (`server/ai.ts`) using `GEMINI_API_KEY` (default `gemini-4-hydrogen` with `gemini-3.5-flash-lite` fallback), plus deterministic `heuristic_fallback` scam detection when AI is unavailable.

## Environment Variables (Names Only)

| Variable | Required In Prod | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (Neon pooled URL recommended) |
| `JWT_SECRET` | Yes (>= 16 chars) | Secret used to sign HttpOnly session JWTs |
| `GEMINI_API_KEY` | Yes (for AI chat) | Server-side Gemini API key (never prefixed with `VITE_`) |
| `GEMINI_MODEL` | No | Optional model override (default `gemini-4-hydrogen`) |
| `ADMIN_PASSCODE` | Recommended | Server-verified passcode for admin portal access |
| `BUDDY_MESSAGING_NUMBER` | No | Official WhatsApp/SMS number displayed during HELLO onboarding |
| `APP_URL` | Recommended | Canonical production origin (`https://buddy-ai-agent-3103.vercel.app`) |
| `ALLOWED_ORIGINS` | Recommended | Comma-separated allowed origins for CORS/CSRF checks |

## Local Development

```bash
npm install
npm run db:migrate:status
npm run db:migrate
npm run dev
```

App and API run together on `http://localhost:3000`.

## Quality & Build Scripts

- `npm run lint` — TypeScript check for frontend & shared types
- `npm run lint:api` — Strict TypeScript check for server, API, scripts, and shared modules
- `npm run check:api` — Bundles `api/index.ts` via esbuild for Vercel compatibility
- `npm run build` — Builds production frontend bundle into `dist/`
- `npm test` — Runs Vitest unit & integration tests (`tests/api.test.ts`, `tests/vercel.test.ts`)
- `npm run diagnose:gemini` — Checks `GEMINI_MODEL`, `GEMINI_API_KEY`, and live response
- `npm run verify:hello -- HELLO-XXXX` — Verifies a senior-owned messaging onboarding token via CLI
