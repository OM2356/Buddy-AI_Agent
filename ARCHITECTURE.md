# Architecture — Buddy Elder AI

## Stack & Deployment Model

- **Single-Origin Deployment (Default: Vercel + Neon PostgreSQL, or Cloud Run via `npm start`)**:
  - Static frontend built to `dist/` (`vite build`).
  - `/api/*` served by Express (`server/app.ts`) via `api/index.ts` on Vercel or directly by `server.ts` on Node 22 (`PORT` env var, default `3000`).
  - Canonical origin: `https://buddy-ai-agent-3103.vercel.app`.
  - No `VITE_API_BASE_URL`; `src/lib/api.ts` calls same-origin `/api/*` paths with `credentials: 'include'`.

## Routing & Frontend (`src/`)

- `src/lib/router.tsx`: `WebRouterProvider` + `useWebRouter()` using `window.history.pushState`.
- `src/lib/api.ts`: Centralized `api` object and `ApiClientError`.
- `src/lib/i18n.ts`: Live localization across `en`, `hi`, `mr`, and `hinglish`.
- `src/index.css`: Tailwind CSS v4 with `@custom-variant dark (&:where(.dark, .dark *));`, text size scaling (`sm | normal | lg | xl`), high contrast, and `prefers-reduced-motion`.

## Security & Authentication (`server/auth.ts`, `server/rate-limit.ts`)

- **Passwords**: `crypto.scrypt` with 16-byte random salt and `crypto.timingSafeEqual`.
- **Sessions**: HS256 JWT signed with `JWT_SECRET` (fails closed with `503 JWT_SECRET_MISSING` in production if missing or `< 16` chars), stored as a SHA-256 hash in `sessions` so logout revokes immediately on the server.
- **Cookies & CSRF**: `buddy_session` `HttpOnly` cookie (`SameSite=None; Secure; Partitioned` on HTTPS, `SameSite=Lax` on local HTTP) + `Origin` / `X-Requested-With` validation on state-changing routes.
- **Rate Limiting**: Only trusts `x-vercel-forwarded-for`, `x-real-ip`, or `x-forwarded-for` when `VERCEL=1`, `RAILWAY_ENVIRONMENT`, or `K_SERVICE` (Cloud Run) is set; otherwise uses `req.socket.remoteAddress`.

## Database (`server/db.ts`, `server/pg-db.ts`, `server/sqlite-db.ts`, `migrations/001_initial.sql`)

- 21 normalized tables defined identically in `migrations/001_initial.sql` and `server/pg-schema.ts`.
- `npm run db:migrate:status` is strictly read-only and never creates `schema_migrations` in status mode.
- `server/seed.ts` populates 4 multilingual digital-safety lessons idempotently.

## AI & Scam Shield (`server/ai.ts`)

- Single model source of truth: `gemini-4-hydrogen` primary with `gemini-3.5-flash-lite` fallback; rejects deprecated or malformed `GEMINI_MODEL` strings.
- Distinguishes missing API key (`503 MISSING_API_KEY`), transient `429` (`RATE_LIMITED`), and daily quota exhaustion (`QUOTA_EXHAUSTED`).
- Scam Checker (`POST /api/scam/check`) uses Gemini JSON schema when available and automatically falls back to deterministic `heuristic_fallback` rules when Gemini is unavailable.
