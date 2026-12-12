# Integration & CI Audit — Buddy Elder AI

Generated from real command execution against `/app/applet`.

## Step 0 Baseline Reproduction

| Command | Outcome | Exact Output / Findings |
| --- | --- | --- |
| `node -v` | PASS | `v22.23.5` |
| `git ls-files server shared tests api .github` | FAIL | `fatal: not a git repository (or any of the parent directories): .git` |
| `npm ci` | FAIL | `npm error code EUSAGE: The npm ci command can only install with an existing package-lock.json or npm-shrinkwrap.json with lockfileVersion >= 1.` |
| `npm run lint` | PASS | `tsc --noEmit` exited `0` |
| `npm run lint:api` | PASS | `tsc --noEmit -p tsconfig.server.json` exited `0` |
| `npm run check:api` | PASS | `esbuild api/index.ts --bundle --platform=node --format=esm --outfile=/tmp/buddy-api-check.mjs --external:pg --external:node:sqlite` (`3.8mb`, exited `0`) |
| `npm run build` | PASS | `vite build` exited `0` (with minor Vite config warning for `__dirname` in `vite.config.ts:22:40`) |
| `NODE_ENV=test JWT_SECRET=ci-test-secret-0123456789abcdef npm test` | PASS | `2 test files passed (2)`, `12 tests passed (12)` |

## Step 1 File Inventory

All imported and CI-required files exist on disk and are not excluded by `.gitignore`:
- `server/ai.ts`
- `server/app.ts`
- `server/vercel-handler.ts`
- `shared/types.ts`
- `tests/api.test.ts`
- `tests/vercel.test.ts`
- `.github/workflows/ci.yml`

## Step 2 Dependency Registry Verification (`npm view <pkg>@<range> version`)

All 23 dependency and devDependency semver ranges in `package.json` resolved cleanly on npm:
- `@google/genai@^3.9.0` -> `3.9.0`
- `@tailwindcss/vite@^4.3.3` -> `4.3.5`
- `@types/pg@^8.23.1` -> `8.23.1`
- `@vitejs/plugin-react@^6.1.1` -> `6.3.1`
- `dotenv@^17.2.3` -> `17.4.2`
- `express@^4.21.2` -> `4.22.3`
- `lucide-react@^0.546.0` -> `0.546.0`
- `motion@^12.23.24` -> `12.43.0`
- `pg@^8.23.1` -> `8.23.1`
- `react@^19.0.1` -> `19.1.10`
- `react-dom@^19.0.1` -> `19.1.10`
- `vite@^8.3.0` -> `8.4.2`
- `vitest@^5.1.2` -> `5.1.2`
- `zod@^4.6.7` -> `4.6.7`
- `@types/node@^22.14.0` -> `22.20.8`
- `@types/react@^19.3.0` -> `19.3.3`
- `@types/react-dom@^19.3.0` -> `19.3.0`
- `autoprefixer@^10.4.21` -> `10.7.1`
- `esbuild@^0.25.0` -> `0.25.12`
- `tailwindcss@^4.3.3` -> `4.3.5`
- `tsx@^4.21.0` -> `4.23.15`
- `typescript@^7.0.2` -> `7.0.2`
- `@types/express@^4.17.21` -> `4.17.25`

## Root Causes & Remediations

1. **Missing `package-lock.json` (`npm ci` failure) & `esbuild` peer mismatch**: Workspace originally had `bun.lock` only, and `esbuild: "^0.25.0"` conflicted with `vite@8.4.2`'s `peerOptional esbuild@"^0.27.0 || ^0.28.0"` during `npm install` (`ERESOLVE`). Updated `esbuild` to `^0.28.0` and generated `package-lock.json` via `npm install` so `npm ci` and `actions/setup-node` `cache: 'npm'` succeed in GitHub Actions.
2. **Uninitialized Git repository (`git ls-files` failure)**: Initialize Git on branch `main`, verify `.gitignore` excludes secrets, `node_modules/`, `dist/`, `data/`, and `*.db*`, and commit all source, test, config, and workflow files.
3. **CI environment configuration (`.github/workflows/ci.yml`)**: Add explicit non-production test env vars (`NODE_ENV: test`, `JWT_SECRET: ci-test-secret-0123456789abcdef`) without any real secrets (`DATABASE_URL`, `GEMINI_API_KEY`).
4. **Minor build/test hygiene**: Replace `__dirname` with `import.meta.dirname` in `vite.config.ts` to eliminate the Vite 8 native config warning, and safely restore `NODE_ENV` in `tests/api.test.ts`.
