# Tasks & Verification Checklist

| Priority | Item | Status | Verification Evidence |
| --- | --- | --- | --- |
| P0 | Auth (scrypt, JWT cookies, server-side logout, CSRF, role & cross-user isolation) | Verified | `tests/api.test.ts` |
| P0 | Production fail-closed guards (`JWT_SECRET_MISSING`, `DATABASE_NOT_PERSISTENT`) | Verified | `tests/api.test.ts` |
| P0 | Proxy-aware rate limiting & no `VITE_` secret exposure | Verified | `server/rate-limit.ts`, `.env.example` |
| P1 | 21-table schema & zero-drift migration check + read-only `db:migrate:status` | Verified | `tests/api.test.ts`, `npm run db:migrate:status` |
| P1 | Serverless bundle (`api/index.ts`) + `lint` + `lint:api` + `build` | Verified | `npm run check:api`, `npm run build` |
| P2 | Gemini AI (`gemini-4-hydrogen` / `gemini-3.5-flash-lite`), `MISSING_API_KEY` 503, Scam Shield `heuristic_fallback` | Verified | `tests/api.test.ts`, `npm run diagnose:gemini` |
| P2 | Check-ins dedupe, lessons persistence, caregiver filtering & revoke, reminders fail/retry/ack, HELLO onboarding, admin | Verified | `tests/api.test.ts` |
| P3 | Responsive UI (375px & desktop), text sizes, high contrast, dark mode, keyboard focus, i18n | Verified | `src/App.tsx`, `src/index.css`, production build |
| P4 | Production live deployment checks on Vercel / Cloud Run | Pending user deploy | Run post-deploy `curl` checklist against live URL |
