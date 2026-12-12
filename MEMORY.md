# Engineering Memory — Buddy Elder AI

- **Canonical Production Origin**: `https://buddy-ai-agent-3103.vercel.app` (single Vercel project + Neon PostgreSQL, or Cloud Run via `npm start`).
- **API Client Rule**: `src/lib/api.ts` is the sole client wrapper and strictly uses relative `/api/*` URLs with `credentials: 'include'`.
- **Serverless Safety**: `server/app.ts` never imports Vite so `api/index.ts` bundles cleanly via `npm run check:api`.
- **Database Safety**: All 21 tables live in `migrations/001_initial.sql` and `server/pg-schema.ts` (verified by `tests/api.test.ts`). Local development falls back to Node 22 `node:sqlite` (`data/buddy.db`); production fails closed with `503 DATABASE_NOT_PERSISTENT` if `DATABASE_URL` is unset.
- **AI Safety**: `GEMINI_API_KEY` stays server-only in `server/ai.ts`. Model defaults are `gemini-4-hydrogen` with fallback `gemini-3.5-flash-lite`. System instructions prohibit requesting OTP/PINs or diagnosing medical conditions and require citing emergency numbers for urgent symptoms.
- **Messaging Onboarding**: Senior-owned phone verification creates a `HELLO-XXXX` token in `pending_hello` state; browser callers cannot directly mark channels `backend_verified` (only server CLI `npm run verify:hello` or authenticated admin endpoint can).
