# Progress

> Why this file exists: a quick snapshot of where the project stands, updated at the end of every milestone.

**Current scope:** core version, M0–M10. M11–M16 deferred (see BACKLOG.md).

## Done

- **M0:** npm workspaces monorepo (`backend`, `frontend`), ESLint 9 + Prettier + EditorConfig, Husky pre-commit running lint-staged, Claude Code commands + reviewer agent, docs stubs, `.env.example`, `.gitignore`, MIT license. Verified: `npm run lint` passes; pre-commit hook blocks a file with lint errors.
- **M1:** zod-validated `config/env.js` (loads root `.env` via Node's `process.loadEnvFile`, fails fast listing every bad key), pino logger, Mongo connection, `AppError`/`asyncHandler`/`errorHandler`/`notFound`/`validate`, `Bin` + `CapturedRequest` models (TTL via per-document `expiresAt`), `slug.js` with collision retry, `app.js`/`server.js` split, `GET /api/health` (200 up / 503 down), graceful shutdown, credential headers redacted from request logs. Jest (native ESM) + `mongodb-memory-server` globalSetup. Verified: 29 tests pass; server boots, health 200, SIGTERM exits 0; bad env exits 1.
- **M2:** `POST/GET /api/bins` with a manage token (SHA-256 hash stored, shown once) and `requireManageToken`; custom aliases (`[a-z0-9-]{3,32}`, reserved words, `409 ALIAS_TAKEN`); `parseBody` (JSON, form, multipart raw, text, binary as base64, malformed JSON kept raw); `ALL /hook/:slug(/*)` with atomic per-bin `seq`; `GET /api/bins/:slug/requests` (newest first, seq cursor); `DELETE` clear (manage token); 1MB limit → JSON 413; per-bin cap pruning (pinned kept). Catcher integration tests scaffolded with Code0 (Task 5, mutation-checked). Verified: 115 tests pass; manual smoke test of every method, bad JSON, 413, 404.

## In progress

- Code0 Task 1 (explain the capture flow, Code Graph + Feature Mapping screenshots) before M3.

## Next

- M3: frontend shell + live inbox

## Known limitations

- Frontend `dev`/`test` scripts arrive in M3; until then `npm run dev` starts only the backend (needs a reachable `MONGODB_URI`).
- `npm run seed` (listed in CLAUDE.md) has no script yet; it lands with the M10 seed script.
- Request listing returns full bodies (up to 1MB each, max 100 per page); a lighter list view can come with M3 if the inbox feels slow.
- See LIMITATIONS.md for product limitations.
