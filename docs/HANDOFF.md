# Handoff: continue Hooksmith from mid-M13

> Why this file exists: work moved from Claude Code to another agent partway through M13. Paste
> everything below the line as the agent's first prompt. Delete this file at the end of M14.

---

You are continuing **Hooksmith**, a self-hostable webhook inspector, in a monorepo at the repo root. It is a graded course project, and the grade depends on process evidence as much as on the code. Work through the plan below one milestone at a time. Do not skip the rules in "Rules you must not break".

## 1. Read these files first, in this order

1. `CLAUDE.md`: the short rules. They apply to you too, even though you are not Claude.
2. `PROJECT_SPEC.md` §7 (milestones M13–M16), §8 (exact commit messages, in order), §9 (Code0 tasks), §11 (Definition of Done), §15 (problem-solving evidence).
3. `docs/PROGRESS.md`: current state.
4. `docs/CODE0_PLAYBOOK.md`: the Schedule table and the Task 4 prompt.
5. `docs/BUGS.md` and the last 3 entries of `docs/PROBLEMS_SOLVED.md`: the format to copy.
6. Only then, the source files that a given step needs. Do not read the whole repo.

## 2. Stack and commands

- Node ESM. The backend runs on Node 20 in production (Render), but Vitest needs Node ≥ 22.12, so develop on Node 22+.
- Backend: Express 4, Mongoose 9, zod 4, pino; tests use Jest (native ESM) + Supertest + `mongodb-memory-server`.
- Frontend: React 18, Vite, Tailwind v4; tests use Vitest + React Testing Library.
- CLI (`cli/`): zero dependencies, tested with `node --test`.
- Commands, run from the repo root:
  - `npm test`: all workspaces
  - `npm run lint`
  - `npm run format:check`
  - `npm run test:coverage -w backend`
  - `npm run build -w frontend`
- A single backend test: `cd backend && NODE_OPTIONS=--experimental-vm-modules npx jest <path>`. Without that flag, Jest fails with "Must use import to load ES Module". **IDE diagnostics show this same error for every test file. It is a false warning, so ignore it.**
- A Husky pre-commit hook runs lint-staged (eslint --fix, prettier). It may reformat files you just wrote. Re-read a file before editing it again.

## 3. Rules you must not break

1. **Never write these files:** `backend/src/services/diffService.js` and `backend/src/services/replayService.js`. The human wrote them in Code0 and owns them.
2. **Code0 Task 4 belongs to the human.** It is the security/concurrency review of `backend/src/lib/safeFetch.js`, `backend/src/lib/ssrfGuard.js` and `backend/src/services/queueService.js`. Do not review or "improve" these three files on your own initiative. When you reach that step, stop and say **"Pausing for Code0 Task 4."**, give the prompt from `docs/CODE0_PLAYBOOK.md`, and wait. After the human reports findings: for each real hole, write a failing test, then fix it and log it in `docs/BUGS.md`. False positives are explained by the human in `docs/CODE0_LOG.md`. The known DNS-rebinding gap in safeFetch is expected to be one of the findings. The fix is to pin the validated IP by giving the request a custom `lookup` that returns only the checked addresses.
3. **Screenshots:** at every Code0 step, tell the human whether to take a screenshot now, what it should show and its file name under `docs/screenshots/code0/`. If none is needed, say so explicitly. Suggested for Task 4: `task4-review.png` (the findings) and `task4-git-workspace.png` (the diff of the fix commit; this Git Workspace screenshot is still missing).
4. **Architecture:**
   - Layers are `routes → controllers → services → models`, and controllers stay thin.
   - Config is read only through `backend/src/config/env.js`, which is zod-validated. There is no `process.env` anywhere else.
   - Errors are thrown as `AppError(status, code, message[, details])`. **`details` is always an array of `{path, message}` or absent.** The UI loops over it, so a 429 that once put an object there broke the forms (see BUGS.md).
   - All outbound HTTP goes through `lib/safeFetch.js`.
   - Async rule actions run only through queue jobs.
   - The catcher (`/hook/:slug`) must never fail because of bad bodies, templates or targets.
   - No `eval`, no `new Function`, and no regex built from user input.
   - React renders sender data as text and never uses `dangerouslySetInnerHTML`. Calls to the API go only through `frontend/src/api/`.
5. **Tests come first for every fix:** write a failing test, find the root cause, make a minimal fix, then add a `docs/BUGS.md` entry with Found by / Symptom / Root cause / Fix / Regression test / Commit. Non-trivial design decisions get a `docs/PROBLEMS_SOLVED.md` entry in the same format as the existing ones.
6. **Commits:** Conventional Commits, one per task. Use the exact §8 messages where one exists, and `fix(scope): …` for bugs. Run `npm test` and `npm run lint` before every commit. Never commit failing tests, `.env` or credentials. Commit only on `main` as before, and **do not push** unless the human says so.
7. **Never look up or copy other projects' source code** (a course rule).
8. Out-of-scope ideas go to `docs/BACKLOG.md`, not into code.
9. **Warnings count as failures.** After each step, check lint warnings, React `act(...)` warnings, unhandled promise rejections in the test output, Mongoose index warnings and npm warnings. Fix them or explain them. Do not let any of them pile up.

## 4. Where things stand (2026-12-13)

**Committed in M13 (all tests green: 763 backend, 414 frontend, 19 CLI):**

- `2c1c4ec` rate limits and the rest of the abuse controls:
  - The new pieces: `lib/rateLimiter.js` (fixed window, injected clock, key cap), `middleware/abuse.js`, and `routes/index.js` → `createRoutes(guards)`. `app.js` → `createApp(guards)` still exports `app` built from env.
  - Env limits: `RATE_LIMIT_HOOK_PER_MIN` (120), `RATE_LIMIT_API_PER_MIN` (300), `BIN_CREATE_PER_DAY` (20) and `BLOCKED_IPS` (exact IPs). They are **off by default when `NODE_ENV=test`**.
  - `DELETE /api/bins/:slug` sends the stream event `bin-deleted`, then closes the stream.
  - Tests: `ownership.integration.test.js` (17 token routes × 3 bad tokens) and `hardening.integration.test.js`.
- `e6a1dfd` frontend:
  - `DeleteBinModal` (type the slug to confirm).
  - `hooks/useDialog.js`, used by `Modal`, `ResponseRulesModal` and `DiffModal`: focus moves into the dialog, Tab stays inside it, Escape closes it and focus is restored to the opener.
  - A per-route `ErrorBoundary` keyed by pathname.
  - 429 messages read `Retry-After` (`api/client.js` `formatWait`).
  - Narrower live regions.
- `5792544` fix: error `details` is always a list.
- `5431e19` tests for `DiffTree`, `RequestList` and `ResponseRulesModal`. These finish the §8 commit `test(frontend): …`.
- `e499420` fix: `package-lock.json` was missing the `cli` workspace, so `npm ci` failed.

**Uncommitted in the working tree (do not throw this away):**

- **A. CI and coverage, ready to commit:**
  - `.github/workflows/ci.yml` has two jobs. On Node 22: lint, format check, backend coverage, frontend tests, CLI tests and the frontend build. On Node 20: backend and CLI tests.
  - `backend/jest.config.js` gains the coverage gate: 80% on `src/services/**` and `src/lib/**`. Measured coverage is 94/87/96/97.
  - `backend/package.json` gains the `test:coverage` script.
- **B. Fixes for the `reviewer` agent's security findings**, with `backend/tests/integration/securityReview.integration.test.js` (12 of 13 pass):
  - F1: hook limiter keys are bounded. `hookSlugKey()` decodes and lowercases the slug, and anything that is not slug-like goes into one shared bucket. A new per-IP total limit across `/hook` is 10× the per-bin limit.
  - F2: live streams are capped per IP (`capConcurrent`, new env `MAX_STREAMS_PER_IP`, default 10, off in tests). Replay now waits for `drain` between batches (`streamService` sink `drain()`).
  - F3: the bin-creation check normalises the path, so `/api/bins/` and `/api/BINS` count too.
  - F4: percent-encoded slugs share the same window (covered by `hookSlugKey`).
  - F5: rule-action loops:
    - `lib/headers.js` adds `HOP_HEADER='x-hooksmith-hops'`, `MAX_RULE_HOPS=3` and `readHops()`. A present but unreadable value counts as the maximum.
    - `actionRunner` sends hop+1 on forward, http_request and notify.
    - `ruleService.enqueueMatchingRules` skips the async actions once the hop count reaches the maximum.
    - `ruleSchemas` rejects targets under `/hook/` on `PUBLIC_BASE_URL` (`isOwnHookUrl`).
  - F6: URL templates (**not finished, the one failing test**):
    - Done: `templating.render` takes an `encode` option (never throws), `actionRunner.renderUrl` URL-encodes every inserted value except a leading `{{vars.x}}`, and the schema only allows `{{vars.*}}` at the very start of a templated URL.
    - **Still wrong:** `encodeURIComponent` leaves `.` alone, so `https://api.x.com{{request.query.p}}` with `p=.evil.com` still changes the host.

## 5. Plan: do these in order

### Step 1: finish F6 and commit the review fixes

- Add a pure helper, e.g. `isFixedHostUrlTemplate(template)` in `backend/src/lib/urlTemplate.js`, with unit tests. It returns true only when:
  - the template starts with a literal `http(s)://` and the authority (the text up to the first `/`, `?` or `#`) contains no `{{`; or
  - it starts with `{{vars.name}}` and the next character is `/`, `?`, `#` or the end of the string.
- Use the helper in two places:
  - in `ruleSchemas` (`http_request.url` and `notify.webhookUrl`), so a bad template gets a 400 with a clear message;
  - in `actionRunner.renderUrl` at run time. If the check fails there, return `''`, which makes safeFetch report an error, and the job fails visibly. This matters because rules stored before the change are not re-validated.
- Update finding 6 in `securityReview.integration.test.js` to expect:
  - a 400 for `https://api.x.com{{request.query.p}}`;
  - `''` from `renderUrl` for the same template;
  - the encoded query for `{{vars.base}}/v1?q={{request.query.p}}`.
- Check that the rule templates in `backend/src/templates/rules.json` still pass the schema.
- Run the full suite **three times** (the stream tests use real sockets) and fix any flakiness.
- **Known pre-existing flaky test:** `m11Hardening.integration.test.js` › `sets expiresAt on done and dead jobs…` sometimes runs before Mongoose has built the TTL index. Add `await Job.init()` before reading the indexes, and add a BUGS.md entry.
- Document everything:
  - In `docs/BUGS.md`, one entry titled "M13 security review (reviewer agent)" with F1–F6, each pointing to its test.
  - In `docs/API.md`: `MAX_STREAMS_PER_IP` and `TOO_MANY_STREAMS`, the per-IP hook total, the hop header and the URL-template rule.
  - Add `MAX_STREAMS_PER_IP=10` to `.env.example`.
  - In `docs/LIMITATIONS.md`, note that IPv6 /64 rotation and shared NAT affect per-IP limits.
  - In `docs/PROBLEMS_SOLVED.md`, one entry on the loop protection: hop header plus own-URL check, and why both are needed.
- Commit: `fix: address issues found in security review (see docs/BUGS.md)`.

### Step 2: CI

- Commit A as `ci: add github actions workflow for lint and tests`. Check first that `npm ci` works in a clean clone.
- If Docker is available, also check Node 20: `docker run --rm -v <clean clone>:/app -w /app node:20-bookworm sh -c "npm ci && npm test -w backend && npm test -w cli"`. The first attempt failed only because of the lockfile, which is fixed now.

### Step 3: pause for Code0 Task 4

Stop and say: "Pausing for Code0 Task 4." Then give the human:

- the prompt from `docs/CODE0_PLAYBOOK.md`;
- the screenshot instructions from rule 3;
- a reminder to fill the Task 4 block in `docs/CODE0_LOG.md` and tick the Schedule box.

After they report back, fix each real finding with a failing test first, log it in BUGS.md and commit with `fix(backend): …`.

### Step 4: Docker and seed

Commit as `chore: add docker compose and seed script`.

- `backend/Dockerfile`:
  - Node 20 alpine, non-root user;
  - copy the root `package.json`, `package-lock.json` and every workspace `package.json`, then `npm ci --omit=dev -w backend`;
  - `CMD ["node","src/server.js"]`, `HEALTHCHECK` on `/api/health`.
- `frontend/Dockerfile`: a multi-stage build (`npm ci`, `npm run build -w frontend`) that ends in nginx. Its `nginx.conf` has an SPA fallback and proxies `/api` and `/hook` to `backend:5000`. **Set `proxy_buffering off` for the stream path**, or SSE will not work.
- `docker-compose.yml`:
  - `mongo:7` with a named volume and a healthcheck;
  - `backend` gets `MONGODB_URI=mongodb://mongo:27017/hooksmith`, `PUBLIC_BASE_URL=http://localhost:8080`, `CORS_ORIGIN=http://localhost:8080` and `depends_on` with the health condition;
  - `frontend` on port 8080;
  - no credentials, and `.env` stays optional.
- Add `.dockerignore` files that leave out `node_modules`, `.env*`, `coverage` and `dist`.
- `backend/scripts/seed.js` and a root `"seed"` script:
  - it uses `config/env.js` and `connectDB`, and **refuses to run when `NODE_ENV=production`**;
  - it creates a demo bin through `binService.createBin`, captures some signed sample requests (reuse `lib/samplePayloads.js` and `captureService`) and adds one rule;
  - it prints the slug, the manage token and the URL `http://localhost:5173/b/<slug>#manage=<token>`, then disconnects.
- Verify:
  - `docker compose config`;
  - `docker compose up --build`, then: health 200, `POST /hook/<slug>` shows up in the UI, and the live stream works through nginx;
  - `npm run seed` against a local Mongo.
- Remove the "seed" limitation from `docs/PROGRESS.md`.

### Step 5: close M13

- Run a fresh-clone test in a temp directory: `git clone`, `npm ci`, `npm test`, `npm run lint`, `npm run format:check`, `npm run build -w frontend`.
- Update `docs/PROGRESS.md`: what is done, the test counts and the remaining limitations. Keep it short.
- Tell the human that M13 is done and suggest clearing the context.

### Step 6: M14 (docs and submission)

Follow PROJECT_SPEC §7 M14 and the §8 commits in order:

1. OpenAPI 3 spec at `docs/openapi.yaml`, served with `swagger-ui-express` at `/api/docs`. It is the one new dependency allowed. Put it after the rate limiter but exclude it from API metering. Add a test that `/api/docs` returns 200.
2. `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/{bug,feature,abuse-report}.md` and a PR template.
3. `API.md` entries for the M1/M2 endpoints (create/get bin, list/clear requests), which are still missing, with curl examples for every endpoint.
4. `ARCHITECTURE.md`: Mermaid sequence diagrams for the catch pipeline and the queue lifecycle.
5. README per PROJECT_SPEC §10, including the gap-analysis table from §6.1. README §13 "AI development experience" is a **human** task: it is written from `CODE0_LOG.md` and the screenshots. Remind the human of it; do not write it yourself.
6. Tag `v1.0.0` only when the human asks, after a clean-clone check.

### Step 7: stretch (only if the human wants it)

- M15 Hold & Respond. Held connections must always clear their timers on resolve, timeout and disconnect, and must respect `MAX_HELD_CONNECTIONS`.
- M16 Monitors.

For both, see PROJECT_SPEC §7.

## 6. Traps that already bit this project

- The test DB is wiped after every test. Limiter state is per app instance, so build a fresh app with `createApp({ limits: … })` in tests.
- Express routes are case-insensitive and accept a trailing slash. Any check on `req.path` must normalise the same way, and `/hook` slugs must be percent-decoded too.
- A `429` and other errors must still carry CORS headers for `/api` (the limiter runs after `cors()`, which exposes `Retry-After`).
- The stream endpoint and health checks are not counted by the API limit.
- The frontend `ApiError.details` is always an array or undefined. Keep it that way.
- `vi.fn().mockRejectedValue(...)` caused an unhandled rejection in one Vitest 5 test; `mockRejectedValueOnce` did not.
- Do not create a new bin per test in a loop against a rate-limited app unless the test sets the limits.
- When you are done with a step, say what you verified and what you did not. Do not claim a browser click-through you did not do.
