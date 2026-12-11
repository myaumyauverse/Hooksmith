# Progress

> Why this file exists: a quick snapshot of where the project stands, updated at the end of every milestone.

**Current scope:** core version, M0–M10. M11–M16 deferred (see BACKLOG.md).

## Done

- **M0:** npm workspaces monorepo (`backend`, `frontend`), ESLint 9 + Prettier + EditorConfig, Husky pre-commit running lint-staged, Claude Code commands + reviewer agent, docs stubs, `.env.example`, `.gitignore`, MIT license. Verified: `npm run lint` passes; pre-commit hook blocks a file with lint errors.
- **M1:** zod-validated `config/env.js` (loads root `.env` via Node's `process.loadEnvFile`, fails fast listing every bad key), pino logger, Mongo connection, `AppError`/`asyncHandler`/`errorHandler`/`notFound`/`validate`, `Bin` + `CapturedRequest` models (TTL via per-document `expiresAt`), `slug.js` with collision retry, `app.js`/`server.js` split, `GET /api/health` (200 up / 503 down), graceful shutdown, credential headers redacted from request logs. Jest (native ESM) + `mongodb-memory-server` globalSetup. Verified: 29 tests pass; server boots, health 200, SIGTERM exits 0; bad env exits 1.

## In progress

- **M2:** commits 1–6 done (bins + manage token, aliases, `parseBody`, `ALL /hook/:slug(/*)`, request listing with seq cursor, inbox clear, 1MB limit, per-bin cap pruning). 102 tests pass. Waiting on Code0 Task 5 (`hook.integration.test.js`) for the final commit.

## Next

- M2: bins + the catcher (bin creation + manage token, custom aliases, raw body parser, `ALL /hook/:slug`, request listing, pruning)

## Known limitations

- Frontend `dev`/`test` scripts arrive in M3; until then `npm run dev` starts only the backend (needs a reachable `MONGODB_URI`).
- `npm run seed` (listed in CLAUDE.md) has no script yet; it lands with the M10 seed script.
- See LIMITATIONS.md for product limitations.
