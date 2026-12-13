# Hooksmith: Claude Code Rules

Full spec: `PROJECT_SPEC.md` (source of truth). This file is the short version loaded every session.

## Stack

Node 20 ESM (backend + zero-dependency `cli/`) · Express 4 · Mongoose · zod · pino · Jest + Supertest + mongodb-memory-server · React 18 + Vite + Tailwind · Vitest + RTL.

## Architecture rules

- Layers: `routes → controllers → services → models`. Controllers are thin. Services hold logic and are framework-free.
- Pure logic goes in `backend/src/lib/` or services (diff, templating, chaos, curl, ssrf, signature) with unit tests.
- Config only via `config/env.js` (zod-validated). No `process.env` elsewhere.
- Errors: throw `AppError(status, code, message)`; one central `errorHandler`. Wrap async handlers.
- The catcher (`/hook/:slug`) must never fail from bad bodies, bad templates, or broken forward targets.
- React: small functional components, logic in hooks, API only via `src/api/`. Render request bodies as text; never `dangerouslySetInnerHTML`.
- No `eval` / `new Function`. No regex in user-defined rules (ReDoS). No heavy UI libraries.
- ALL outbound HTTP (replay, rule actions, monitors) goes through `lib/safeFetch.js`. Async rule actions run only via `queueService` jobs, never inline.
- Redaction happens at ingest, before DB write and SSE broadcast.
- DB: tests use `mongodb-memory-server` (Jest globalSetup); dev/demo use `MONGODB_URI` (Atlas or Docker). Never hardcode URIs or commit credentials.
- Held connections (delay and Hold & Respond) must always clear timers on resolve/timeout/disconnect and respect `MAX_HELD_CONNECTIONS`.
- **Frontend aesthetics & tokens:** Self-hosted `IBM Plex Sans` + `JetBrains Mono` (`public/fonts/`), semantic `@theme` / `html.dark` tokens only (no raw `slate-*`/`indigo-*`/`violet-*` or glowing neon accents), Render-inspired obsidian monochrome surfaces paired with semantic status pills, layered hairline grids, and `prefers-reduced-motion`-safe staggered reveals.
- Files reserved for the human + Code0 (do NOT write them): `diffService.js`, `replayService.js`, and the first scaffold of `hook.integration.test.js`. Ask the human when you reach them.

## Workflow

- One milestone at a time (PROJECT_SPEC §7). Plan first, wait for approval, then code.
- Tests with or before logic. Run `npm test` and `npm run lint` before every commit.
- Conventional Commits, one per task, messages from PROJECT_SPEC §8. Never commit `.env` or failing tests.
- After solving any non-trivial problem, append an entry to `docs/PROBLEMS_SOLVED.md` (problem, options considered, decision, proof test, commit). See PROJECT_SPEC §15.
- Never look up or copy other projects' source code.
- Bugs: failing test first, root cause, minimal fix, log in `docs/BUGS.md`.
- Out-of-scope ideas go to `docs/BACKLOG.md`, not into code.
- Code0 tasks (PROJECT_SPEC §9) are done by the human. Stop and say "Pausing for Code0 Task N."
- At the start of every milestone, read the Schedule in `docs/CODE0_PLAYBOOK.md` and tell the human which Code0 task (if any) is due, with its prompt.
- Keep context small: read only needed files, don't reprint files, suggest `/clear` after each milestone.

## Commands

`npm run dev` (both apps) · `npm test` · `npm run lint` · `npm run format` · `npm run seed`

## Slash commands

`/milestone <id>` · `/commit` · `/review` · `/bug <description>` · `/progress`
