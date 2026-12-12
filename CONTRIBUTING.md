# Contributing to Hooksmith

Thank you for helping improve Hooksmith.

## Local Setup

Requirements: **Node.js >= 20** (Node 22+ recommended for Vite/Vitest), **npm >= 10**, and MongoDB (local, Docker, or Atlas — integration tests use `mongodb-memory-server` automatically).

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm install
cp .env.example .env
npm test
npm run lint
npm run format:check
```

Optional Docker Compose full stack + dev sample seed:

```bash
docker compose up --build
docker compose exec -e NODE_ENV=development backend node scripts/seed.js
```

## Architecture & Code Rules

Please check [CLAUDE.md](CLAUDE.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before opening a PR:

- **Backend layers:** `routes → controllers → services → models`, with pure framework-free logic in `backend/src/lib/`.
- **Environment config:** Read `process.env` only in `backend/src/config/env.js` (zod-validated).
- **Security invariants:**
  - All outbound HTTP must go through `backend/src/lib/safeFetch.js`.
  - Never use `eval`, `new Function`, or dynamically constructed regular expressions from user input.
  - Render untrusted payload strings as plain React text (never `dangerouslySetInnerHTML`).
- **Errors:** Throw `AppError(status, code, message[, details])` where `details` is always an array of `{ path, message }` or omitted.
- **CLI workspace:** `cli/` must stay dependency-free (Node 20 built-ins only).

## Workflow & Pull Requests

1. Write unit/integration tests alongside or before implementation changes.
2. Ensure every check passes locally:
   - `npm test`
   - `npm run test:coverage -w backend` (≥ 80% on `services/` and `lib/`)
   - `npm run lint`
   - `npm run format:check`
3. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat(scope): ...`, `fix(scope): ...`, `docs: ...`).
4. For bug fixes, add a failing regression test first and record non-trivial root causes in `docs/BUGS.md`.
5. Never commit `.env`, secrets, tokens, or unrelated local files.
