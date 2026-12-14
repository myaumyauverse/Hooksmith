# Hooksmith: Self-Hosted Webhook Inspector, Simulator & Replay Studio

> A free, open, self-hostable, zero-signup alternative to webhook.site (feature gaps analysed against its Dec 2026 pricing page, see Section 6). It captures any HTTP request, shows it live,
> answers with programmable (and deliberately broken) responses, forwards it, replays it, diffs it,
> and verifies its signature. It also ships the debugging and automation features that paid tools gate behind plans (history, export, custom URLs, rule-based workflows, retry queues, localhost forwarding).

**Read this file fully, then follow Section 0 (Operating Rules) before touching any code.**

---

## 0. Operating Rules for Claude Code (READ FIRST)

1. **Work milestone by milestone** (Section 7). Never start milestone N+1 before N's acceptance checks pass.
2. **Plan first.** For each milestone, present a short plan (files to create/change, tests to write) and wait for approval.
3. **Test-first for logic.** Pure logic (diff, templating, chaos decision, HMAC, SSRF guard, curl builder) gets unit tests written *before or with* the implementation.
4. **One commit per task** listed in the milestone, using the exact Conventional Commit messages in Section 8. Never batch unrelated changes. Never commit failing tests, secrets, or `.env`.
5. **Keep context small.** Read only the files you need. Do not re-print whole files. Suggest `/clear` at the end of each milestone.
6. **No scope creep.** If an idea isn't in this spec, add it to `docs/BACKLOG.md` instead of building it.
7. **Bugs:** log every non-trivial bug in `docs/BUGS.md` (symptom, root cause, fix, regression test, commit hash).
8. **Code0 tasks (Section 9) are done by the human in VS Code, not by you.** When a milestone reaches one, stop and say: "Pausing for Code0 Task N."
9. **Explainability rule:** every module gets a short header comment on *why* it exists. The author must be able to explain every line in an interview.
10. At the end of each milestone, update `docs/PROGRESS.md` (done / next / known limitations).

---

## 1. Product Definition

**Problem:** Webhooks (Stripe, Razorpay, GitHub, Slack...) are invisible server-to-server calls. Developers can't see
what was sent, can't re-trigger it without redoing a real action, can't test how the sender reacts to failures,
and can't compare a working payload to a broken one. Existing tools (webhook.site, RequestBin, Hookdeck, Beeceptor)
gate replay, forwarding, history, templating and chaos behind paid plans.

**Solution:** Hooksmith gives a developer an instant URL (no login). Anything sent to it is captured and shown live.
They can then script the response, simulate failures, forward, replay, diff, verify signatures, and export.

**Core user workflows**
1. *Capture:* Open app → get URL → point Stripe/curl at it → watch requests arrive live.
2. *Inspect:* Click request → headers, query, pretty body, raw body, metadata, signature check.
3. *Simulate:* Configure the response (status, headers, body template, delay, chaos rules).
4. *Replay:* Re-send any captured request to `localhost:3000/...` and see status + latency.
5. *Compare:* Pick two requests → structural diff.
6. *Automate:* Auto-forward every request to a target URL.
7. *Share/Export:* cURL, JSON, CSV, HAR export; shareable read-only link.

---

## 2. Tech Stack & Conventions

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node 20+ (ESM) | native `fetch`, `AbortController`, `crypto` |
| API | Express 4 | required by brief |
| DB | MongoDB + Mongoose | required by brief |
| Validation | `zod` | one schema = validation + types of truth |
| Security | `helmet`, `cors`, `express-rate-limit` | baseline hardening |
| Logging | `pino` + `pino-http` | structured logs |
| Live updates | **Server-Sent Events (SSE)**, polling fallback | simple, no WebSocket lib, works through proxies |
| Frontend | React 18 + Vite + Tailwind | minimal, fast |
| Tests (BE) | Jest + Supertest + `mongodb-memory-server` | real DB behavior, no external service |
| Tests (FE) | Vitest + React Testing Library (few, targeted) | critical components only |
| Lint/format | ESLint + Prettier + Husky + lint-staged | enforced quality |
| CI | GitHub Actions (lint + test) | visible quality signal |

**Conventions:** ESM everywhere. Layering is `routes → controllers → services → models`. Controllers are thin
(parse/validate, call service, shape response). Services hold business logic and are framework-free so they are unit-testable.
Pure functions live in `backend/src/lib/`. No business logic in React components, so use custom hooks. Config is read only in `config/env.js`
(validated by zod at boot; app refuses to start on invalid env). Errors are thrown as `AppError(statusCode, code, message)` and
handled in one error middleware. API error shape: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }`.

---

## 3. Repository Layout

```
hooksmith/
├── backend/
│   ├── src/
│   │   ├── config/        env.js, db.js, logger.js
│   │   ├── models/        Bin.js, CapturedRequest.js
│   │   ├── controllers/   binController.js, hookController.js, requestController.js, exportController.js, streamController.js
│   │   ├── services/      binService.js, captureService.js, responseService.js, chaosService.js,
│   │   │                  replayService.js, forwardService.js, diffService.js, signatureService.js,
│   │   │                  exportService.js, streamService.js, cleanupService.js,
│   │   │                  ruleEngine.js, actionRunner.js, queueService.js, notifyService.js, monitorService.js (stretch)
│   │   ├── lib/           AppError.js, asyncHandler.js, templating.js, curlBuilder.js, ssrfGuard.js,
│   │   │                  headers.js (hop-by-hop lists), slug.js, parseBody.js, jsonPath.js, safeFetch.js, redact.js, backoff.js
│   │   ├── routes/        apiRoutes.js, hookRoutes.js, index.js
│   │   ├── middleware/    errorHandler.js, validate.js, rateLimit.js, requireManageToken.js, notFound.js
│   │   ├── validators/    binSchemas.js, requestSchemas.js
│   │   ├── app.js         # exports app (for Supertest)
│   │   └── server.js      # boots DB + listen + graceful shutdown
│   ├── tests/
│   │   ├── unit/          diff, templating, chaos, curlBuilder, ssrfGuard, signature, parseBody
│   │   ├── integration/   hook, bins, replay, forward, stream, export
│   │   └── helpers/       testApp.js, factories.js
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/           client.js (fetch wrapper, error normalisation), endpoints.js
│   │   ├── hooks/         useBin, useRequests (SSE + fallback), useReplay, useLocalBins, useClipboard
│   │   ├── components/
│   │   │   ├── layout/    TopBar, Sidebar, SplitPane, ThemeToggle
│   │   │   ├── requests/  RequestList, RequestRow, RequestInspector, BodyViewer, HeadersTable, FilterBar
│   │   │   ├── response/  ResponseRulesModal (tabs: Basic, Headers, Template, Chaos, CORS)
│   │   │   ├── replay/    ReplayPanel, ReplayHistory
│   │   │   ├── diff/      DiffModal, DiffTree
│   │   │   ├── forward/   ForwardRulesPanel
│   │   │   └── common/    Badge, Button, Modal, Toast, EmptyState, Spinner
│   │   ├── pages/         Landing.jsx, BinWorkspace.jsx, NotFound.jsx
│   │   ├── lib/           format.js, methodColors.js
│   │   ├── App.jsx, main.jsx
│   └── package.json
├── cli/  hooksmith-cli (zero-dependency `listen --forward` localhost tunnel client)
├── docs/  ARCHITECTURE.md, API.md, PROGRESS.md, BUGS.md, BACKLOG.md, CODE0_LOG.md, LIMITATIONS.md, screenshots/
├── scripts/  seed.js, send-sample-webhooks.sh
├── .github/workflows/ci.yml
├── .claude/ (commands, agents)    CLAUDE.md    PROJECT_SPEC.md
├── .env.example  .gitignore  .editorconfig  docker-compose.yml  README.md  LICENSE
└── package.json   # root scripts: dev, test, lint (uses concurrently)
```

---

## 4. Data Models

### `Bin`
| Field | Type | Notes |
|---|---|---|
| `slug` | String, unique, indexed | 8 hex chars from `crypto.randomBytes(4)`, retry on collision |
| `manageTokenHash` | String | SHA-256 of a secret token returned **once** at creation; owner proof without accounts |
| `name` | String? | optional label |
| `response.status` | Number 200–599 (default 200) | 1xx excluded: informational interim responses (webhook.site's API uses the same 200–599 range) |
| `response.headers` | `[{key, value}]` (max 20) | custom response headers |
| `response.contentType` | String (default `application/json`) | |
| `response.body` | String (max 100KB, default `{"ok":true}`) | supports templating |
| `response.templating` | Boolean | enable `{{ }}` templates |
| `response.delayMs` | Number 0–30000 | long delays hold a socket open, so total held connections are capped (`MAX_HELD_CONNECTIONS`, per-bin and global); excess requests get `503` + `Retry-After` |
| `response.listenSeconds` | Number 0–10 (default 0) | **Hold & Respond** (M15): keep the caller waiting this long for a manual response |
| `vars` | `{key: value}` (max 20) | per-bin **global variables** usable as `{{vars.key}}` in templates and rule actions |
| `response.jitterPct` | Number 0–50 | ± random jitter on delay |
| `response.cors` | Boolean (default true) | adds permissive CORS headers + handles `OPTIONS` |
| `chaos.failRatePct` | Number 0–100 | probabilistic failure |
| `chaos.failStatus` | Number (default 503) | |
| `chaos.failFirstN` | Number 0–50 | deterministic: first N hits fail (retry testing) |
| `chaos.dropConnection` | Boolean | simulate socket reset (destroy socket) |
| `rules` | `[{id, name, enabled, match:'all'\|'any', conditions:[{path, op, value}], actions:[...], queue:{concurrency, ratePerMin, maxRetries}}]` (max 10) | automation rules (Section 7, M11) |
| `alias` | String, unique, optional | custom URL like `/hook/my-stripe-test` (3–32 chars `[a-z0-9-]`, reserved words blocked). Stored as the bin `slug` |
| `retention` | `{maxRequests (10–5000, default 1000), expiry: '1h'\|'1d'\|'7d'\|'30d'\|'never'}` | replaces fixed 50-request / 1-week limits |
| `redaction` | `{headers:[String], bodyPaths:[String]}` | values masked as `[REDACTED]` **before** persisting |
| `signature` | `{enabled, secret, header, algo, encoding, prefix}` | HMAC verification config |
| `requestCount` | Number | atomic `$inc` (also drives failFirstN) |
| `expiresAt` | Date | TTL index; default now + 7 days; sliding on activity |
| `createdAt` | Date | |

### `CapturedRequest`
`binSlug` (idx), `seq` (per-bin incrementing number), `method`, `path`, `fullUrl`, `query` (Object), `headers` (Object, lowercased keys),
`contentType`, `rawBody` (String; base64 if binary), `isBinary` (Bool), `parsedBody` (Mixed; JSON or parsed form), `sizeBytes`, `ip`,
`userAgent`, `responseStatus`, `responseLatencyMs`, `chaosTriggered` (Bool), `chaosReason` (`failFirstN|failRate|drop|null`),
`signature` `{checked, valid, reason}`, `actionResults` `[{ruleId, actionType, status, latencyMs, error, at}]`,
`replayHistory` `[{targetUrl, status, latencyMs, error, responseSnippet, replayedAt}]`, `tags` [String], `pinned` (Bool), `receivedAt` (idx).
Compound index `{binSlug:1, receivedAt:-1}`. TTL index on `receivedAt` (7 days) unless `pinned`. Per-bin cap (default 500, oldest unpinned pruned).

### `Job` (durable action queue, M11)
`binSlug`, `requestId`, `ruleId`, `actionIndex`, `action` (snapshot), `status` (`pending|running|done|failed|dead`), `attempts`, `maxRetries`,
`nextRunAt` (idx), `lockedAt`, `lastError`, `result`, `createdAt`. Unique index `{requestId, ruleId, actionIndex}` for idempotency.
Compound index `{status:1, nextRunAt:1}` for the claim query.

### `Monitor` (stretch, M16)
`binSlug`, `url`, `method`, `intervalSec` (min 30), `timeoutMs`, `expectStatus`, `expectKeyword`, `state` (`up|down|unknown`), `lastCheckAt`, `history[]` (capped 100).

---

## 5. API Surface

**Catcher (public):** `ALL /hook/:slug` and `ALL /hook/:slug/*`
Pipeline: *find bin → (404 if missing/expired) → read raw body (limit 1MB) → build record → atomic `$inc` requestCount (get hit number) →
decide chaos outcome → compute delay+jitter → render response (template) → persist record → broadcast via SSE → evaluate `respond` rules, enqueue matching async rule actions as durable jobs →
sleep → respond.* A capture must **never** fail because of a bad body, a bad template, or a broken forward target.

**Bins:**
- `POST /api/bins` → `{ bin, manageToken }` (token shown once)
- `GET /api/bins/:slug` → public config (never includes secrets/manage hash)
- `PATCH /api/bins/:slug` → update config (**requires** `X-Manage-Token`)
- `DELETE /api/bins/:slug` → delete bin + requests (manage token)
- ~~`POST /api/bins/:slug/clone`~~ → not built; moved to `docs/BACKLOG.md`

**Requests:**
- `GET /api/bins/:slug/requests?method=&q=&status=&since=&limit=&cursor=` (cursor pagination, newest first; `q` searches headers/body text)
- ~~`GET /api/requests/:id`~~ → not built; the list and the SSE stream already return full requests
- `PATCH /api/requests/:id` → tags/pinned
- `DELETE /api/requests/:id`, `DELETE /api/bins/:slug/requests` (clear inbox)
- `GET /api/bins/:slug/stream` → SSE (`event: request`, `event: cleared`, heartbeat comment every 25s)

**Power features:**
- `POST /api/requests/:id/replay` `{ targetUrl, overrideHeaders?, overrideBody? }` → `{status, latencyMs, headers, bodySnippet, error}`
- `GET /api/requests/diff?a=&b=` → `{added, removed, changed, unchanged, headerDiff}`
- `POST /api/requests/:id/verify-signature` `{secret?, header?, algo?}` (ad-hoc verification)
- `GET /api/requests/:id/curl` → `{ curl }`
- `GET /api/bins/:slug/export?format=json|csv|har` (download)
- `POST /api/bins/:slug/test-webhook` → server fires a sample payload (Stripe/GitHub/Razorpay presets) at the bin
- `GET /api/health`

**Automation (M11):**
- `GET/POST /api/bins/:slug/rules`, `PATCH/DELETE /api/bins/:slug/rules/:ruleId` (manage token)
- `POST /api/bins/:slug/rules/:ruleId/rerun` `{requestIds?[] | all:true}` → enqueue jobs for past requests (limit 200)
- `GET /api/bins/:slug/jobs?status=` · `POST /api/jobs/:id/retry` (dead/failed → pending)

**Hold & Respond (stretch, M15):** `POST /api/requests/:id/respond` `{status, headers?, body?}` (manage token) resolves a held request; `409` if it already completed or timed out.

**Monitors (stretch, M16):** `GET/POST /api/bins/:slug/monitors`, `PATCH/DELETE /api/bins/:slug/monitors/:monitorId`, `POST /api/bins/:slug/monitors/:monitorId/check-now` (all manage token).

**Cross-cutting:** rate limit catcher per IP+slug (e.g. 120/min) and API per IP; body size limits; `helmet`; request IDs; graceful shutdown.

---

## 6. Feature Catalogue & Competitive Gap Analysis

### 6.1 What webhook.site gates (from its Dec 2026 pricing page) and our answer

Free webhook.site URLs expire after 1 week and stop at 50 requests. Paid plans (Basic $9, Pro $19, Enterprise $69 per month) unlock the rest.

| webhook.site feature | Their plan | Hooksmith answer | Milestone |
|---|---|---|---|
| 50-request cap / 1-week expiry on free URLs | Paid to remove | Configurable retention: history up to 5000/bin, expiry `1h…30d` or `never` | M10 |
| Request history 1k / 10k / 100k | Paid tiers | Per-bin `maxRequests` (default 1000, env-configurable ceiling) | M10 |
| Custom URLs (`/yourname`) | Paid | Custom alias at bin creation, free | M2 |
| Non-expiring URLs | Paid | `expiry: never` | M10 |
| Export to CSV | Paid | **Free** JSON + CSV + HAR export (with CSV-injection protection), whole inbox or the current filter | M10 |
| Request notes, inbox counter (`0/50`), newest/oldest sort, mark all read | Free UI | Notes on any request (with tags + pin), `N / maxRequests` counter, sort toggle, unread markers + "mark all read" | M10, M10.6 |
| Copy menu (URL, subdomain URL, email, DNS, ID) | Free UI | Copy menu: hook URL, slug, view link, edit link, sample cURL (subdomain/email/DNS out of scope, see 6.3) | M10.6 |
| Form Builder (form widget that posts to the URL) | Free UI | **Form builder**: pick fields and a theme, copy escaped HTML, safe live preview; submissions land in the bin | M10.6 |
| XHR Redirect / Redirect Now (browser re-sends requests to another URL) | Free UI | **Forward from this browser**: the open tab re-sends each new request (or one on demand) to a target such as `localhost`; results shown per request. The CLI (M12) stays the robust path | M10.6 |
| API access | Paid | Full REST API; manage token acts as the API key | M2–M11 |
| **Custom Actions** (workflows on each request) | Paid | **Declarative rules engine**: conditions + actions (forward, templated HTTP request, Slack/Discord notify, conditional response) | M11 |
| Replay workflows over past requests | Paid | **Re-run a rule on past requests** | M11 |
| **Queued actions / Queue Profiles** (rate limits, async) | Paid | **Durable Mongo-backed job queue**: retries with backoff, per-rule rate limit + concurrency, dead-letter, manual retry | M11 |
| **Localhost forwarding via CLI** | Paid | `hooksmith listen <slug> --forward :3000` (zero-dependency CLI over SSE) | M12 |
| Schedules & uptime monitors | Paid (1 / 5 / unlimited) | Monitors with state-change alerts (stretch) | M16 |
| Data-privacy controls | Options exist | Ingest-time header/body-path **redaction** | M10 |
| Single-request replay, response templating | (inside Custom Actions) | One-click replay with overrides; safe `{{ }}` templating | M7, M8 |
| Chaos / failure simulation, payload diff, HMAC signature check | Not listed on pricing page | **Included**: failFirstN, failRate, connection drop, structural diff, signature verifier | M5, M9 |
| API `listen` option: hold the caller until a response is set via the Set Response endpoint (from their API docs) | API | **Hold & Respond**: pause the caller up to 10s and answer manually from the UI or API | M15 |
| Global Variables and Templates sections (from their docs) | Docs | Per-bin `{{vars.x}}`; built-in rule templates (Stripe failed payment → Discord, GitHub push → forward, …) | M11 |
| API docs + Examples pages | Docs | OpenAPI spec + Swagger UI at `/api/docs`, curl examples in README | M14 |
| Token-creation rate limit (20/day free, 60/min subscribed, per their API docs) | API | Stricter bin-creation limiter + abuse controls | M13 |
| Databases, Users & Roles, SAML SSO, Custom Domains, Email/DNS hooks, 20+ native integrations (Office 365, AWS, Sheets, SFTP, MySQL…) | Paid | **Out of scope** (see 6.3) | n/a |

**Pitch line:** "Everything a developer needs to debug and automate webhooks (retention, rules, retry queues, localhost tunnel, chaos testing, diffing) with no signup, no request cap, and data that stays on your own machine."

### 6.2 Features by tier

**Tier 1: MVP (Day 1)**
F1 Instant bin + URL · F2 Catch-all ingestion (any method/body, never crashes) · F3 Live inbox (polling → SSE) · F4 Inspector (headers, query, pretty/raw body, metadata) ·
F5 Configurable response (status, body, content-type) · F6 Send Test Webhook · F7 Clear inbox / delete request · F8 "My bins" in `localStorage` · F9 **Custom alias URL**

**Tier 2: Differentiators (Day 2)**
F10 Custom response headers + CORS/preflight · F11 Delay + jitter · F12 Chaos (failRate, **failFirstN**, drop connection) · F13 Safe response templating ·
F14 One-click replay with overrides + history · F15 Recursive JSON + header diff · F16 cURL export · F17 HMAC signature verification (GitHub, Stripe, generic) ·
F18 Search + filters · F19 Manage-token ownership · F20 **Retention controls** (cap, expiry incl. never) · F21 **Redaction** · F22 Export JSON/CSV/HAR · F23 Tags + pin

**Tier 3: Automation & Reach (Day 3, the "beats the paid plan" layer)**
F24 **Automation rules engine** (conditions → actions) · F25 **Conditional response action** · F26 **Durable job queue** (retry/backoff, rate limit, concurrency, dead-letter) ·
F27 **Re-run rules on past requests** · F28 Slack/Discord/generic notify action · F29 **`hooksmith` CLI localhost forwarding** · F30 Dark mode, error boundary, a11y · F31 CI + Docker Compose

**Stretch (only if ahead of schedule)**
F32 Monitors / schedules with up→down alerts (M16) · F33 Keyboard shortcuts · F34 Read-only share link · F35 Clone bin

### 6.3 Deliberately out of scope (say this in the README; it shows judgment)
- **Users, Roles, SAML SSO:** accounts are excluded by design (zero-signup is the product). Ownership is a manage token.
- **Custom domains with SSL:** self-hosted, so put it behind any reverse proxy (Caddy/nginx) and use your own domain; document it.
- **Databases feature, 20+ native integrations:** the generic `http_request` action + Slack/Discord notify covers the 80% case.
- **User-supplied JavaScript in actions:** safe sandboxing in Node needs isolated VMs (`vm` is not a security boundary). The declarative engine + templating avoids RCE entirely. Documented trade-off.
- **Email hook / DNS hook:** need SMTP/DNS servers on privileged ports. Backlog (`smtp-server` package is the path).
- **Subdomain URLs (`<slug>.hooks.example`):** need wildcard DNS and a wildcard TLS certificate. Backlog; path-based hook URLs cover the same use.

### 6.4 Backlog (docs/BACKLOG.md)
Email hook via `smtp-server` · request schema inference · JSONPath assertions with alerts · OpenAPI spec · bulk replay · password-protected bins ·
Playwright E2E · HAR import · contract snapshot testing · sandboxed JS actions (isolated-vm) · Redis pub/sub for multi-instance SSE and queue.

### 6.4b Inspiration taken from webhook.site's API docs and support site
- **`listen` + Set Response:** their API can keep a caller waiting while a response is set elsewhere. We turn it into an interactive "Hold & Respond" panel (M15).
- **`timeout` capped at 30s and rate limited more strictly when high:** we copy the idea *and* the reasoning: long delays hold sockets, so held connections are capped and shed with `503` (M5).
- **Status range 200–599:** adopted (1xx are interim responses, not final).
- **Token creation is rate limited and can require captcha/email verification:** we add a stricter bin-creation limiter and a documented `BLOCKED_IPS` env list (M13). Captcha is deliberately out of scope.
- **Docs sidebar (Usage & Auth, Examples, Global Variables, Templates, Schedules, CLI, FAQ, News, Open Source):** mapped to OpenAPI + Swagger (M14), `vars` and rule templates (M11), monitors (M16), CLI (M12), FAQ in README, `CHANGELOG.md` as our "News", LICENSE/CONTRIBUTING as "Open Source".
- **Support site topics (Support, Feature Request, Data Protection, Refund, Abuse):** mapped to `.github/ISSUE_TEMPLATE/` (bug, feature request, **abuse report**), `SECURITY.md`, a privacy/data-handling section in the README (what is stored, retention, redaction), and a `/api/health` plus README "status" note in place of their uptime page. Refund n/a (free).
- **Their support policy ("support for subscribed customers"):** our counter-position is a public FAQ + GitHub Discussions/Issues for everyone.

### 6.5 Cut order if you fall behind (cut from the top, never touch Tier 1–2 core)
1. M16 monitors → 2. M15 Hold & Respond → 3. Rule templates + global variables → 4. Tags/pin + HAR export → 5. Dark mode → 6. Slack/Discord notify (keep forward + http_request) → 7. Re-run rules → 8. CLI polish (keep basic `listen --forward`).

---

## 7. Milestones (3-Day Plan)

Each milestone: **Goal → Tasks → Acceptance → Tests → Stop point.** Estimated hours in brackets.

### DAY 1: Foundation + MVP (≈7h)

**M0 · Repo, tooling, guardrails [1h]**
- Init git; monorepo layout; root scripts (`dev`, `test`, `lint`, `format`); ESLint/Prettier/EditorConfig; Husky + lint-staged; `.env.example`; `.gitignore`.
- Create `CLAUDE.md`, `.claude/commands/*`, `.claude/agents/reviewer.md` (Appendix A), `docs/` stubs, `LICENSE`.
- Acceptance: `npm run lint` passes on empty skeleton; pre-commit hook runs.

**M1 · Backend core [1.5h]**
- `config/env.js` (zod), `db.js`, `logger.js`, `AppError`, `asyncHandler`, `errorHandler`, `notFound`, `validate` middleware.
- `Bin` + `CapturedRequest` models with indexes; `slug.js` (collision retry); `app.js`/`server.js` split; `/api/health`; graceful shutdown.
- Acceptance: server boots, `/api/health` returns 200, invalid env fails fast with clear message.
- Tests: slug generator, env validation, health route.

**M2 · Bins + the Catcher [2h]** (the heart of the product)
- `POST/GET /api/bins`; manage token generation + hashing (`requireManageToken` middleware).
- **Custom alias:** optional `alias` on create becomes the slug; validate `[a-z0-9-]{3,32}`, block reserved words (`api`, `hook`, `admin`, `health`, `static`…), `409 ALIAS_TAKEN` on collision.
- `parseBody.js`: raw `Buffer` → `{rawBody, isBinary, parsedBody}` supporting JSON, urlencoded, multipart (store raw), text, empty, malformed JSON (keep raw, `parsedBody=null`).
- `captureService` + `hookController` for `ALL /hook/:slug(/*)`; 1MB limit → `413` with a JSON error; unknown/expired slug → `404`.
- `GET /api/bins/:slug/requests` (newest first, cursor), `DELETE` clear, per-bin cap pruning.
- Acceptance: `curl -X POST .../hook/<slug> -d '{bad json'` returns 200 and is stored with raw body; GET/PUT/DELETE/PATCH/OPTIONS all captured.
- Tests (integration): every method, malformed JSON, empty body, large body (413), unknown slug (404), ordering, pruning cap.

**M3 · Frontend shell + live inbox [2h]**
- Vite + Tailwind; `api/client.js`; Landing page (Create Bin) → `/b/:slug` workspace; `useLocalBins` (stores slug + manageToken in localStorage).
- `TopBar` (URL + Copy + Send Test Webhook), `RequestList`, `RequestInspector` (headers/query/body tabs), empty/loading/error states, toasts.
- `useRequests`: polling every 2s for now (SSE comes in M6).
- `POST /api/bins/:slug/test-webhook` (server-side sample sender).
- Acceptance: full demo loop works end-to-end from the browser. **This is a submittable MVP, so tag `v0.1.0`.**

**M4 · Response configuration [0.5h to close Day 1]**
- `PATCH /api/bins/:slug` (manage token), `responseService` applies status/body/contentType.
- `ResponseRulesModal` (Basic tab). Zod validation with friendly UI errors.
- Acceptance: change to 500 → next curl gets 500.

### DAY 2: Differentiators (≈7.5h)

**M5 · Simulation engine [1.5h]**
- Custom response headers; CORS toggle + automatic `OPTIONS` preflight response; delay + jitter. Delay up to 30s; enforce `MAX_HELD_CONNECTIONS` (per bin + global) with `503` + `Retry-After` when exceeded; release the slot in `finally` and on client abort (`req.on('close')`).
- `chaosService.decide({hitNumber, chaosConfig, rng})` as a **pure function** returning `{fail, status, reason, drop}`. Inject RNG so tests are deterministic.
- failFirstN uses atomic `$inc` result so concurrent requests never double-count. dropConnection destroys the socket.
- Record `chaosTriggered/chaosReason` on the request; badge in the UI.
- Tests: chaosService matrix (N=0, N=2, rate 0/100, rng stubs), concurrency test (20 parallel hits, exactly N failures).

**M6 · Realtime streaming [1h]**
- `streamService` (in-memory pub/sub keyed by slug; cleanup on `close`); SSE endpoint with heartbeat; emit `id: <seq>` on every event and honor `Last-Event-ID` by replaying missed requests from MongoDB (the CLI in M12 relies on this); `useRequests` uses `EventSource`, auto-reconnect, falls back to polling.
- Document the single-instance limitation (would need Redis pub/sub or Mongo change streams to scale; note in `LIMITATIONS.md`).
- Tests: SSE integration (connect, receive event on capture, disconnect cleans listener).

**M7 · Templating [1h]**
- `lib/templating.js`: tiny, safe `{{path.to.value}}` resolver plus helpers (`uuid`, `now`, `random.int`, `timestamp`). Whitelisted context (`request.body/headers/query/method/path`, `hit`). Missing path → empty string. Never uses `eval`/`Function`. Output length capped.
- Template tab with live preview against the latest captured request.
- Tests: nested paths, missing keys, injection attempts (`{{constructor.constructor(...)}}`, `__proto__`), cap.

**M8 · Replay + SSRF guard + safeFetch [1.5h]**
- `lib/headers.js` (hop-by-hop set: connection, keep-alive, proxy-*, te, trailer, transfer-encoding, upgrade, host, content-length).
- `ssrfGuard`: only http/https; resolves DNS and blocks private/link-local/metadata IPs (169.254.169.254, 10/8, 172.16/12, 192.168/16, ::1, fc00::/7) **unless** `ALLOW_PRIVATE_TARGETS=true` (default true in dev because replaying to `localhost:3000` is the core use case; default false when `NODE_ENV=production`). Re-check after redirects (`redirect: 'manual'`).
- `replayService`: AbortController 10s timeout, timing via `performance.now()`, response snippet capped at 2KB, never throws, returns structured error (`ECONNREFUSED`, `TIMEOUT`, `BLOCKED_TARGET`). Optional header/body overrides. Persist to `replayHistory`.
- Extract `lib/safeFetch.js` (SSRF guard + timeout + manual redirects + capped response read). Replay, automation actions (M11) and monitors (M16) **all** reuse it. One hardened outbound path.
- UI: `ReplayPanel` + `ReplayHistory`.
- Tests: header stripping, timeout (slow local server), dead port, blocked IP, redirect-to-private blocked, capped response read.

**M8.5 · Hosting: frontend on Vercel, backend on Render [1h]** (added after M8 at the owner's request)
- **Why split:** Vercel runs backend code as short-lived serverless functions. Hooksmith's backend needs one long-running process: SSE streams with an in-memory `eventHub`, held connections (delay, Hold & Respond) counted in memory, and the M11 queue worker loop. On serverless, each instance has its own memory, so live updates and caps would break. The static React build is a perfect fit for Vercel, and the Express server goes to a host that runs a normal Node process (Render web service, free tier). The database is MongoDB Atlas (free cluster).
- **Frontend (Vercel):** `frontend/vercel.json` with an SPA fallback (`/(.*)` → `/index.html`) and security headers. `VITE_API_BASE_URL` (build-time) is used by `api/client.js` and `streamUrl`. When it is empty, relative URLs are used as today (the Vite proxy in dev). The browser talks to the backend directly, cross-origin. Live streams are not proxied through Vercel rewrites, because proxied requests are cut off after a time limit.
- **Backend (Render):** a `render.yaml` blueprint: Node 20, `npm ci`, start `npm start -w backend`, health check `/api/health`. Env: `NODE_ENV=production`, `MONGODB_URI` (Atlas, set in the dashboard, never committed), `CORS_ORIGIN` (the Vercel URL), `PUBLIC_BASE_URL` (the Render URL, so hook URLs point at the backend), `ALLOW_PRIVATE_TARGETS=false`. A new `TRUST_PROXY` env var (zod-validated, default off) sets Express `trust proxy`, so `req.ip` is the real sender behind Render's proxy. The M13 rate limits depend on this.
- **Atlas:** a free cluster and a dedicated database user with a strong password. Network access is `0.0.0.0/0`, because Render's free tier has no fixed outbound IP; this is documented as a limitation.
- **Production behaviour to verify:** replay to a public URL works; replay to `127.0.0.1` or `localhost` returns `BLOCKED_TARGET` (the M12 CLI is the hosted answer for localhost); the hook URL shown in the UI is the Render URL; SSE live updates work cross-origin.
- **Docs:** `docs/DEPLOY.md` (step by step: Atlas → Render → Vercel, with every env var), a README "Live demo" link, and LIMITATIONS: Render free sleeps after ~15 minutes idle (the first webhook after that waits ~30–60s, and the sender may time out), single instance only, Vercel preview URLs are not in `CORS_ORIGIN`.
- Tests: `client.js` builds URLs from `VITE_API_BASE_URL`, with and without a trailing slash; `streamUrl` with a base; `env.test.js` for `TRUST_PROXY` parsing and production defaults (`ALLOW_PRIVATE_TARGETS` false). Manual smoke checklist in `DEPLOY.md`.

**M9 · Diff + cURL + Signature [1.5h]**
- `diffService.diff(a, b)` pure recursive (objects, arrays by index, primitives, null vs undefined vs `{}`/`[]`, type changes, key order ignored) returning path-based lists, e.g. `changed: [{path:"data.object.amount", from:999, to:1099}]`. Plus header diff.
- `curlBuilder`: correct shell-quoting (single quotes with `'\''` escape), skips hop-by-hop headers, handles binary/base64 (`--data-binary @-` hint), method flags.
- `signatureService`: `verify({rawBody, headers, config})` for GitHub (`X-Hub-Signature-256`), Stripe (`Stripe-Signature` with timestamp tolerance), generic HMAC; **constant-time compare** (`crypto.timingSafeEqual`, length-guarded).
- UI: `DiffModal` with colored tree; copy-curl button; signature badge ✔/✘ with reason.
- Tests: ≥15 diff cases, curl quoting torture tests (quotes, `$`, newlines, unicode), signature fixtures (valid, tampered, wrong secret, stale timestamp).

**M10 · Search, export, retention & privacy [1.5h]**
- `q`/`method`/`status` filters server-side (bounded text match, no unindexed regex scans; document approach); also `since`/`until`/`sort=asc|desc` params (mirrors webhook.site's Requests API); `FilterBar` with a newest/oldest toggle; tags + pin + **note** (`PATCH /api/requests/:id` with the manage token: `tags` ≤10 × 32 chars, `pinned`, `note` ≤1000 chars); delete one request.
- **Export is free** (webhook.site puts CSV behind a paid plan): the export uses the same filters as the list, so "export what I see" works.
- Export JSON/CSV/HAR (escape CSV formula injection: prefix cells starting with `= + - @` with `'`).
- **Retention:** per-bin `maxRequests` (10–5000) and `expiry` (`1h|1d|7d|30d|never`); TTL via `expiresAt` (sliding on activity; `never` = no TTL); pinned requests survive pruning; `cleanupService` sweep.
- **Redaction:** `lib/redact.js` masks configured headers and JSON body paths as `[REDACTED]` at ingest, *before* persisting or broadcasting (also applied to curl/export). Preset toggle "Redact auth headers".
- Tests: filters, CSV injection, HAR shape, expiry modes, prune keeps pinned, redaction never leaks to DB/SSE/export.

**M10.5 · Playground UI + share links [3.5h]** (added after M8.5 at the owner's request: the backend is far ahead of the UI)
- **Goal:** the UI should feel like a full webhook playground, not a basic list. Same stack (Tailwind + small components, no UI kits), same rules (bodies rendered as text, never `dangerouslySetInnerHTML`).
- **No accounts** (unchanged, §6.3). Collaboration uses **capability links**: a *view link* `/b/<slug>` (live inbox, inspect, copy cURL; works today) and an *edit link* `/b/<slug>#manage=<token>`. On load, the fragment's token is checked against the server (a cheap token check endpoint), saved to `hooksmith.bins`, and removed from the address bar with `history.replaceState`. The fragment is never sent to any server, so the token stays out of logs. A wrong token is refused before it is saved. `ShareModal` shows both links with copy buttons and a warning that the edit link grants full control. Closes the BACKLOG "Show and import manage token" item.
- **Landing:** hero (what it does in one line), "Create playground" CTA with optional alias, feature grid (live inbox, simulate, chaos, templating, replay, signatures), recent bins from local history.
- **App shell:** left sidebar with this browser's bins; status strip (live/polling dot, request count, current response status, chaos on/off, delay); TopBar with hook URL, Copy, Share, Response, Send test webhook.
- **Getting started (empty bin):** hook URL plus copyable snippets (cURL, fetch, Python `requests`) built from the hook URL; one-click sample buttons (Stripe, GitHub, Razorpay).
- **Request list:** method colour chips, status, size, relative time, client-side quick filter (server filters stay in M10), keyboard navigation (`j`/`k`, `/` focuses the filter).
- **Inspector:** Pretty / Raw / cURL views; a collapsible JSON tree built from parsed data (text nodes only, depth- and size-capped), copy buttons on values and headers; metadata card (IP, size, content type, response sent, chaos outcome).
- **Response presets:** one-click presets in the Response modal (Stripe success, 500 flaky via chaos, slow 5s, 429 with `Retry-After`, 204 empty) that fill the existing fields; nothing new on the server.
- **Polish (moved here from M13):** dark mode (system default, toggle remembered in localStorage), skeletons, empty states, consistent spacing/typography tokens, focus rings and keyboard access.
- **Tests:** share-link import (valid token saved and stripped from the URL, wrong token refused, malformed fragment ignored), snippet quoting matches `curlBuilder` rules, JSON tree caps and no HTML injection, preset fills, theme toggle, keyboard navigation.
- **Cut order inside M10.5 if short on time:** keyboard nav → response presets → sidebar → JSON tree (keep Pretty/Raw). Never cut share links, getting started or dark mode.

**M10.6 · Playground extras: copy menu, inbox state, form builder, browser forwarding [2.5h]** (added after M10.5 at the owner's request, after reviewing webhook.site's free UI: take the features, not the look)
- **Design rule:** Hooksmith keeps its own layout (sidebar, status strip, indigo accent, inspector tabs). Features are matched or beaten; screens are not copied.
- **Copy menu** in the top bar: hook URL, slug, view link, edit link (only with a token), a ready cURL command. Keyboard accessible (menu button, arrow keys, Escape).
- **Inbox state:** counter `shown / maxRequests` in the list header; unread markers from a per-bin "last seen seq" in localStorage, "Mark all read", unread count in the sidebar and the tab title.
- **Form builder** (`/b/:slug/form`, frontend only): add, reorder and remove fields (text, email, number, textarea, select, checkbox, date, hidden), required flag, three own themes (plain, card, dark). Output is HTML with every attribute and text value escaped by one `escapeHtml`, `method="POST"` to the hook URL as `application/x-www-form-urlencoded`. Live preview is rendered as React elements from the same field model (never the HTML string, never `dangerouslySetInnerHTML`). Copy HTML button.
- **Forward from this browser** (the free answer to "XHR Redirect"): a toggle plus target URL per bin (saved in localStorage). While on, each new request arriving over SSE is re-sent by the browser with `fetch` (same method, body; headers minus the ones browsers forbid and hop-by-hop); a "Forward now" button re-sends the selected request. Status, latency or a plain error (CORS, refused) are shown on the request. Runs in the user's browser, so it never touches `safeFetch` or the server; documented limits: the tab must stay open, the target must allow CORS for non-simple requests, nothing is retried (the CLI in M12 is the robust path).
- **Tests:** copy menu items and keyboard; unread markers and mark-all-read; form builder escaping (`"`, `<`, `&` in labels, names and options), field model → HTML snapshot, preview never renders raw HTML; forward request builder (forbidden headers dropped, GET/HEAD without body), forwarding only new requests, toggle persistence, error display.
- **Cut order inside M10.6:** form builder themes → unread in tab title → forward now button. Never cut the copy menu or browser forwarding.

### DAY 3: Automation, Reach & Delivery (≈8h, the "beats the paid plan" day)

**M11 · Automation engine: rules, actions, durable queue [3.5h]** (replaces webhook.site's paid Custom Actions + Queue Profiles)
- **Rule schema (zod):** `{name, enabled, match:'all'|'any', conditions:[{path, op, value}], actions:[…], queue:{concurrency 1–5, ratePerMin 1–600, maxRetries 0–8}}`.
  Ops: `eq, neq, contains, startsWith, exists, gt, lt, in`. **No regex and no JS eval** (ReDoS/RCE). Paths via `jsonPath.js`: `body.data.amount`, `headers.x-event`, `query.id`, `method`, `path`.
- **Sync action `respond`:** first matching rule overrides status/headers/body (templated) *before* the response is sent, e.g. `body.amount > 1000 → 402`.
- **Async actions** (run via queue, all through `safeFetch`): `forward` (passthrough original method/headers/body), `http_request` (templated url/method/headers/body, reuses the M7 engine), `notify` (Slack/Discord/generic JSON, templated message).
- **Queue (`queueService`):** `Job` collection; worker loop (1s tick) claims atomically with `findOneAndUpdate({status:'pending', nextRunAt:{$lte:now}}, {$set:{status:'running', lockedAt:now}})`;
  exponential backoff with jitter (`lib/backoff.js`, injectable clock/rng); `maxRetries` exhausted → `dead`; stale-lock recovery (`running` > 60s → `pending`);
  per-rule token bucket for `ratePerMin`; concurrency cap; graceful shutdown drains in-flight jobs; unique `{requestId, ruleId, actionIndex}` makes enqueue idempotent.
- **Re-run:** `POST /rules/:ruleId/rerun` enqueues jobs for past requests (idempotency key includes a rerun id so reruns are intentional).
- **Global variables:** `bin.vars` exposed to templates/actions as `{{vars.name}}` (so a Discord webhook URL or API key lives in one place; values never returned by public `GET /api/bins/:slug`; masked in UI).
- **Rule templates:** ship 4–5 built-in presets as a JSON file (`templates/rules.json`: Stripe failed payment → Discord, GitHub push → forward to localhost, any 5xx test → respond 503…); UI "Use template" pre-fills the rule form.
- Results written to `request.actionResults`; SSE `job` event updates the UI live.
- **UI:** `RulesPanel` (condition rows + action editor with templated fields + validation), job list with status badges, "Retry dead job" and "Re-run on past requests" buttons.
- Acceptance: rule "if `body.type == 'payment.failed'` → notify Discord + forward to localhost" works; killing the target causes visible retries then `dead`; retry button revives it.
- Tests: evaluator matrix (every op, missing paths, type coercion), two concurrent workers never run the same job, backoff schedule with fake clock, rate limit honoured, dead-letter, rerun idempotency, action failure never changes the catcher response, `respond` override precedence.

**M12 · `hooksmith` CLI (localhost forwarding) [1h]** (replaces paid "Localhost Forwarding")
- `cli/` workspace, **zero dependencies**, Node 20. `node cli/bin.js listen <slug> --forward http://localhost:3000 [--server http://host:5000] [--path-prefix /api]`.
- Reads the SSE stream via `fetch` + stream reader, parses events, resumes with `Last-Event-ID` after disconnects, reconnects with backoff.
- Re-sends each request locally (same method/headers/body, hop-by-hop stripped; the list is duplicated from `lib/headers.js` with a comment pointing to it), prints `POST /webhook  200  14ms`, never crashes if the local app is down.
- Why it matters: when Hooksmith is **hosted**, the server cannot reach your `localhost`; the CLI is the production-grade answer, and the dev-mode SSRF allowance is no longer needed in prod.
- Tests: CLI against a local HTTP server and a mocked SSE source (events, reconnect, target down).

**M13 · Ownership, hardening, polish, CI, Docker [1.5h]**
- Ownership matrix tests (public can read/capture; only token holder mutates); rate limits (catcher + API, `429` + `Retry-After`); **stricter bin-creation limiter** (e.g. 20/day/IP, configurable; modelled on webhook.site's free token creation limit); `BLOCKED_IPS` env deny-list; delete bin.
- Error boundary, accessibility pass (dark mode and skeletons moved to M10.5); Vitest + RTL tests for `RequestList`, `ResponseRulesModal` validation, `DiffTree`.
- `reviewer` agent security pass (SSRF, ReDoS, prototype pollution, header injection in custom response headers, XSS in body viewer, templating escapes, queue poison jobs).
- GitHub Actions (lint + backend/frontend/cli tests); `docker-compose.yml` (mongo + backend + frontend); seed script; coverage ≥ 80% on `services/` and `lib/`; fresh-clone test.

**M14 · Docs & submission [2h]**
- **OpenAPI 3 spec** (`docs/openapi.yaml`) served with Swagger UI at `/api/docs` (`swagger-ui-express`); curl examples for every endpoint in `API.md`.
- **Repo health (inspired by their support site):** `CHANGELOG.md` (Keep a Changelog), `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/{bug,feature,abuse-report}.md`, PR template, README FAQ + data-handling/privacy section.
- README (Section 10) including the **gap-analysis table from 6.1**, `ARCHITECTURE.md` (Mermaid sequence diagrams for catch pipeline and queue lifecycle), `API.md`, `LIMITATIONS.md`, finish `CODE0_LOG.md`, screenshots + 60–90s GIF/Loom, tag `v1.0.0`, verify from a clean clone.

**M15 · Hold & Respond: interactive responses (STRETCH, 1h, do this first if you have time)** (inspired by webhook.site's API `listen` option)
- When `response.listenSeconds > 0`, the catcher stores the request as `pending`, registers an in-memory resolver (`Map<requestId, {resolve, timer}>`), broadcasts an SSE `pending` event, and **waits up to N seconds** for a manual response; on timeout it falls back to the bin's default response.
- `POST /api/requests/:id/respond` (manage token) resolves the promise with custom status/headers/body; double-resolve guarded (`409`); timer cleared; resolver removed on client abort; counts toward `MAX_HELD_CONNECTIONS`.
- UI: a pending request shows a countdown badge and a "Respond now" form (status, body, headers, quick presets 200/400/500). Great live demo: Stripe-style caller waits while you click "500".
- Tests: resolves before timeout, falls back on timeout, double-respond `409`, abort cleans up, held-connection cap.

**M16 · Monitors & schedules (STRETCH, 1.5h, only if M14 is done or you are ≥1.5h ahead)**
- `Monitor` model + `monitorService` scheduler (tick every 10s; due monitors checked via `safeFetch`); checks status, keyword, timeout; state machine `unknown→up→down→up` with alerts **only on transitions** through the `notify` action; capped history; `check-now` endpoint; simple `MonitorsPanel`.
- Tests: transition alerts fire once, timeout counted as down, scheduler doesn't double-check.

**Time budget:** Day 1 ≈ 7h · Day 2 ≈ 7.5h · Day 3 ≈ 8h · total ≈ 22.5h (M15 optional +1h, M16 optional +1.5h). If you can only give ~18h, apply the cut order in 6.5.

---

## 8. Git & Commit Plan (Conventional Commits, in order)

Branching: work on `main` with small commits for speed, or `feat/*` branches merged with `--no-ff` for a cleaner history. Either is fine; be consistent. Tag releases `v0.1.0` (after M4) and `v1.0.0` (end).

```
# M0
chore: initialize monorepo with backend and frontend workspaces
chore: add eslint, prettier, editorconfig and husky pre-commit hooks
docs: add project spec, CLAUDE.md and claude code commands
chore: add .env.example, gitignore and MIT license

# M1
feat(backend): add validated env config, logger and mongo connection
feat(backend): add AppError, asyncHandler and centralized error middleware
feat(backend): add Bin and CapturedRequest mongoose models with indexes
feat(backend): add app/server split with health route and graceful shutdown
test(backend): add unit tests for slug generation and env validation

# M2
feat(backend): add bin creation with manage token and slug collision retry
feat(backend): support custom bin aliases with reserved-word and collision checks
feat(backend): add resilient raw body parser for json, form, text and binary
feat(backend): implement catch-all hook ingestion for all http methods
feat(backend): add request listing with cursor pagination and inbox clearing
feat(backend): enforce body size limit and per-bin request cap pruning
test(backend): add integration tests for catcher edge cases

# M3
feat(frontend): scaffold vite react app with tailwind and api client
feat(frontend): add landing page with bin creation and local bin history
feat(frontend): add workspace layout with top bar and request list
feat(frontend): add request inspector with headers, query and body tabs
feat(backend): add send-test-webhook endpoint with sample payload presets
feat(frontend): add polling-based live inbox and send test webhook button
chore: release v0.1.0 mvp

# M4
feat(backend): add bin response configuration with manage-token protection
feat(frontend): add response rules modal with validation feedback

# M5
feat(backend): add custom response headers, cors toggle and preflight handling
feat(backend): add response delay with jitter
feat(backend): cap held connections for long delays and shed load with retry-after
feat(backend): add pure chaos decision service with fail-first-n and failure rate
feat(backend): add connection drop simulation and chaos metadata on requests
feat(frontend): add chaos tab and chaos badges in request list
test(backend): add chaos service matrix and concurrent fail-first-n tests

# M6
feat(backend): add sse stream service with heartbeat, event ids and Last-Event-ID resume
feat(frontend): switch live inbox to EventSource with polling fallback
test(backend): add sse integration tests

# M7
feat(backend): add safe response templating engine without eval
feat(frontend): add template editor with live preview
test(backend): add templating tests including injection attempts

# M8
feat(backend): add ssrf guard with dns resolution and redirect checks
feat(backend): implement replay service with timeout, header sanitization and history
feat(backend): extract safeFetch for guarded outbound requests
feat(frontend): add replay panel and replay history
test(backend): add replay, safeFetch and ssrf guard tests

# M8.5
feat(frontend): support a separate api base url for hosted builds
feat(backend): add trust proxy setting for hosted deployments
chore: add vercel config for the frontend and render blueprint for the backend
docs: add deployment guide and hosted limitations

# M9
feat(backend): implement recursive json diff service with path-based output
feat(backend): add curl builder with safe shell quoting
feat(backend): add hmac signature verification for github, stripe and generic schemes
feat(frontend): add diff modal, curl copy button and signature badge
test(backend): add diff, curl quoting and signature fixture tests

# M10
feat(backend): add search, method and status filters for request listing
feat(backend): add tags, pin, notes and single request deletion
feat(backend): add json, csv and har export with csv injection protection
feat(backend): add configurable retention with request cap, expiry modes and cleanup sweep
feat(backend): add ingest-time redaction for headers and json body paths
feat(frontend): add filter bar, tags, pin, export menu and retention/privacy settings
test(backend): add filter, export, retention and redaction tests

# M10.5
feat(backend): add manage token check endpoint for share links
feat(frontend): add share modal with view and edit links and token import from the url fragment
feat(frontend): redesign landing page and add app shell with bins sidebar and status strip
feat(frontend): add getting started panel with copyable snippets and sample buttons
feat(frontend): add json tree, raw and curl views to the request inspector
feat(frontend): add response presets, request list keyboard navigation and quick filter
feat(frontend): add dark mode, skeletons and design tokens
test(frontend): add share link, json tree, presets and theme tests

# M10.6
feat(frontend): add copy menu with hook url, slug, share links and curl
feat(frontend): add inbox counter, unread markers and mark all read
feat(frontend): add form builder with escaped html output and safe preview
feat(frontend): add forwarding from the browser with per-request results
test(frontend): add copy menu, unread, form builder and browser forward tests

# M11
feat(backend): add json-path resolver and safe condition evaluator
feat(backend): add rule model with zod validation for conditions and actions
feat(backend): add conditional respond action evaluated before response
feat(backend): add durable mongo job queue with atomic claim and retry backoff
feat(backend): add per-rule rate limiting, concurrency and dead-letter handling
feat(backend): add forward, http-request and slack/discord notify actions
feat(backend): add rule re-run on past requests
feat(backend): add per-bin global variables and built-in rule templates
feat(frontend): add automation rules builder and job status panel
test(backend): add rule engine, queue claim/retry and re-run tests

# M12
feat(cli): scaffold hooksmith cli with sse client and reconnect
feat(cli): forward captured requests to localhost with header sanitization
docs(cli): document hooksmith listen usage
test(cli): add cli forwarding tests against local server

# M13
feat(backend): add rate limiting, bin-creation limiter, blocked-ip list and bin deletion with ownership tests
feat(frontend): add dark mode, error boundary, skeletons and accessibility improvements
test(frontend): add component tests for list, rules modal and diff tree
fix: address issues found in security review (see docs/BUGS.md)
ci: add github actions workflow for lint and tests
chore: add docker compose and seed script

# M14
docs: add architecture, api reference and limitations
docs: add openapi spec with swagger ui at /api/docs
docs: add changelog, contributing, security policy and issue templates
docs: add code0 usage log
docs: add comprehensive readme with gap analysis and screenshots
chore: release v1.0.0

# M15 (stretch)
feat(backend): add hold-and-respond mode with pending requests and manual respond endpoint
feat(frontend): add pending request countdown and respond-now panel
test(backend): add hold-and-respond timeout, resolve and cleanup tests

# M16 (stretch)
feat(backend): add monitor model and scheduler with transition alerts
feat(frontend): add monitors panel
test(backend): add monitor scheduler tests
```

Bug fixes use `fix(scope): ...` plus a regression test in the same or immediately following commit.

---

## 9. Code0 Plan (15% of score + 5% understanding)

Use the **Code0 VS Code extension** yourself (not Claude Code) for these five. Log each in `docs/CODE0_LOG.md`.

| # | File / Task | You verify independently |
|---|---|---|
| 1 | **Understand the codebase:** ask Code0 to explain `captureService` + `hookController` flow and draw the request pipeline | Compare its explanation to actual behavior by adding `console.log`/debugger; correct anything it got wrong; use result in `ARCHITECTURE.md` |
| 2 | **`diffService.js`:** generate recursive diff for nested objects/arrays/null | Write your own edge-case tests (`null` vs `{}`, array length change, type change); record bugs found |
| 3 | **`replayService.js` refactor:** AbortController timeout + hop-by-hop stripping | Replay to a dead port and to a 15s-slow server; confirm structured error, no crash |
| 4 | **Security/concurrency review of `safeFetch`/`ssrfGuard` + `queueService`:** ask Code0 to find holes (SSRF bypass, double-claim races, poison jobs) | Reproduce each claimed hole with a test; reject false positives and say why |
| 5 | **Integration tests scaffold** for the catcher (malformed JSON, 503, delay) | Run `npm test`, mutate the code to break behavior and confirm tests fail (mutation sanity check) |

**Log template (copy per task):**
```
### Task N: <title>
- Goal / prompt used:
- What Code0 produced:
- What I independently verified (commands, tests, manual checks):
- Bugs / issues I found or fixed:
- Final outcome (files, commit hash):
```

---

## 10. README Outline (10% of score)

1. Name, one-line pitch, badges (CI, license) · 2. Demo GIF + screenshots · 3. Problem & solution · 4. Feature list (with tiers) ·
5. Tech stack · 6. Architecture (Mermaid diagram + layer explanation) · 7. Quick start (`git clone`, `.env`, `docker compose up` **or** manual) ·
8. Usage walkthrough (curl examples, replay, chaos, templating) · 9. API overview (link to `docs/API.md`) · 10. Testing (`npm test`, coverage) ·
11. Design decisions & trade-offs (SSE vs WS, no-auth manage token, SSRF policy, in-memory pub/sub) · 12. Known limitations ·
13. **AI development experience**: how Code0 was used + 5 tasks summary (link to `CODE0_LOG.md`) and how Claude Code was used for scaffolding with human review ·
14. Roadmap/backlog · 15. License.

---

## 11. Definition of Done

- [ ] Fresh clone → `docker compose up` (or documented manual steps) → app works with no extra config
- [ ] All Tier 1 + Tier 2 features work; Tier 3 as time allows (listed honestly)
- [ ] `npm run lint` and `npm test` pass; backend coverage ≥ 80% on `services/` and `lib/`
- [ ] No secrets in repo; `.env.example` complete
- [ ] `docs/BUGS.md`, `LIMITATIONS.md`, `CODE0_LOG.md` filled in
- [ ] Demo GIF/Loom (≤ 2 min) following the script below
- [ ] `/api/docs` (Swagger) loads and matches the real API; repo-health files present
- [ ] `docs/PROBLEMS_SOLVED.md` has 8+ entries, each with proof (test or command)
- [ ] README has a "Prior art and what's different" section
- [ ] Gap-analysis table in README matches what actually works (no overclaiming)
- [ ] Queue demo: kill target → visible retries → `dead` → manual retry succeeds
- [ ] CLI works against a running server (`listen --forward`)
- [ ] Author can explain: catch pipeline, atomic counters, SSE, durable queue claim/retry/backoff, rule evaluator safety, SSRF guard, diff algorithm, HMAC compare, templating safety

**2-minute demo script:** create bin → send test webhook → inspect → set chaos "fail first 2 with 503" → fire curl 3× and show 503, 503, 200 →
open two requests and show the diff → replay one to a local server and show latency → toggle signature verification → add a rule (`body.type == 'payment.failed'` → Discord notify + forward) → point it at a dead port, show retries then dead-letter → retry → run `hooksmith listen` to forward to localhost → export cURL.

---

## 12. Known Limitations to Document Honestly
- SSE pub/sub is in-memory, so single-instance only (scale path: Redis pub/sub or Mongo change streams).
- Bin ownership is bearer-token based; losing the token loses edit rights (by design, no accounts).
- Free-text search is bounded/approximate for very large inboxes.
- Replay to private networks is disabled in production mode by SSRF policy.
- Multipart bodies are stored raw, not parsed per-part.
- Job queue worker is in-process and Mongo-backed (durable across restarts, safe with multiple workers via atomic claim), but SSE fan-out is still single-instance.
- No user-supplied JavaScript actions (declarative rules only) by design; no email/DNS hooks; no accounts/SSO/custom-domain management.

---

## 13. Database Strategy (MongoDB environments)

The brief requires MongoDB for storage, so the real app must run on a real MongoDB. Use three setups, each for what it is good at.

| Environment | Database | Why |
|---|---|---|
| **Automated tests** (`npm test`, CI) | `mongodb-memory-server` | A real `mongod` started per test run: fast, isolated, no setup for graders. Not a mock, so TTL indexes, unique indexes and atomic `findOneAndUpdate` behave for real. First run downloads a mongod binary (internet needed once, then cached). |
| **Local dev + demo video** | **Atlas Free cluster** (recommended) or local Docker Mongo | Data must survive restarts to demo retention/TTL and the job queue, and a reviewer can inspect real documents. Both use the same `MONGODB_URI`. |
| **Evaluator quick start** | `docker compose up` (Mongo included) | One command from a fresh clone, no accounts, no credentials. |

Rules:
- `MONGODB_URI` is the only connection setting; `.env.example` defaults to `mongodb://127.0.0.1:27017/hooksmith`. Tests never read it: they start their own in-memory server in Jest `globalSetup`.
- **Do not use the in-memory server for dev or the demo.** Data vanishes on restart, so queue durability and expiry can't be shown.
- Atlas Free limits to respect (re-check mongodb.com/docs/atlas/reference/free-shared-limitations): about 0.5 GB storage, about 100 operations/second throttle, 32 MB in-memory sort limit, no server-side JavaScript (`$where`, map-reduce). We use none of these; keep indexes in place and the queue tick at 1s.
- Atlas setup: DB user with a strong password and access only to the `hooksmith` database; Network Access allowlist (your IP; `0.0.0.0/0` only briefly for a demo); copy the URI into `.env` (git-ignored). If `mongodb+srv://` fails with a `querySrv` DNS error on your network, use Atlas's standard (non-SRV) connection string.
- Never commit credentials; if a URI leaks, rotate the DB user password immediately.
- Indexes: `autoIndex` in dev/test; `scripts/ensure-indexes.js` for production-like runs so TTL and unique indexes definitely exist.

---

## 14. Deadline-Compressed Schedule

The 72-hour clock started when the assessment email arrived (it was received roughly 16 hours before this plan was written, so about **56 hours remain**). Treat the milestone "Days" as work blocks, not calendar days.

| Block | Work | Hours | Checkpoint |
|---|---|---|---|
| 1 (now) | M0–M4 MVP, push tag `v0.1.0` | ~7 | Public repo with a working MVP (your safety net) |
| Sleep | | 8 | |
| 2 | M5–M10 | ~7.5 | Differentiators work; Code0 tasks 1–3 logged |
| Sleep | | 8 | |
| 3 | M11–M13 | ~6 | Rules, queue, CLI work; CI green |
| 4 | M14 docs + demo recording + fresh-clone test | ~2 | Submission-ready |
| Stretch | M15 Hold & Respond (then M16) only if ahead | 1–2.5 | |
| **Buffer** | **at least 6 hours untouched before the deadline** | 6 | Submit inside the buffer |

Hard rules: push to GitHub after **every** milestone. If Block 2 overruns by more than 2h, apply the cut order in 6.5 immediately. Submit early: the email asks for a repo link, not a last-minute upload.

---

## 15. Originality, Prior Art & Problem-Solving Evidence (15% of the grade)

**Prior art (be upfront in the README).** The idea of a webhook inspector is not new: webhook.site, RequestBin and Hookdeck are the well-known ones, and other open-source projects exist (including an unrelated GitHub project with a similar name, built in TypeScript with PostgreSQL). The brief lets you pick any idea and grades *approach, structure, code and testing*, so originality of the idea is not scored; **originality of your implementation and your reasoning is.**

Rules:
- Do not read, copy or adapt other projects' source code. Design from this spec and your own understanding.
- Add a README section **"Prior art and what's different"**: credit webhook.site/RequestBin/Hookdeck, then list your real differences (MongoDB-backed durable queue, atomic fail-first-N chaos, no-`eval` declarative rules, SSRF-guarded replay, redaction at ingest, CLI localhost forwarding).
- Check the project name is not already taken (GitHub search + npm) before you create the repo.

**`docs/PROBLEMS_SOLVED.md`** is where the marks come from. After finishing each item below (or any hard bug), add an entry:
`Problem → why it's hard → options considered → decision and why → proof (test name or reproducible command) → commit hash`.
Aim for **at least 8 entries** by submission. An entry without proof doesn't count.

Starter list (each maps to code and tests already in this spec):
1. Capture *any* body without crashing (malformed JSON, binary, empty, oversize): raw buffer first, tolerant parsing second.
2. Deterministic failure injection under concurrency (fail the first N hits): atomic `$inc`, tested with parallel requests.
3. Live updates without WebSockets, and no lost events after reconnect: SSE with event ids and `Last-Event-ID` resume.
4. SSRF through a user-supplied replay URL: DNS resolution check, private-range blocking, manual redirect re-checks.
5. Hop-by-hop header handling in replay, forwarding and cURL export.
6. Structural diff semantics: `null` vs `{}`, arrays, type changes, key order.
7. Response templating without `eval` and without prototype pollution.
8. Resource exhaustion from held/delayed connections: caps, timers always cleared on disconnect.
9. Queue races and poison jobs: atomic claim, stale-lock recovery, backoff, dead-letter.
10. Secrets leaking into DB, SSE, logs or exports: redaction at ingest; CSV formula injection.
11. Timing attacks on signature checks: constant-time HMAC compare.
12. Choosing MongoDB indexes, TTL and cursor pagination for an append-heavy collection.

**Interview framing:** for each entry you must be able to say what the naive solution was, why it fails, and show the test that proves your fix.


### 15.1 How the design differs (use in README + interview)
| Area | Choice here | Why it is a real engineering decision |
|---|---|---|
| Response rules | Declarative conditions (`eq/gt/contains/...`), **no user JavaScript** | Executing user-supplied JS on a public endpoint is an RCE risk; Node `vm` is not a security boundary |
| Failure testing | `failFirstN` using an atomic `$inc` counter | Deterministic retry testing that stays correct under concurrent requests |
| Outbound HTTP | One `safeFetch` with SSRF guard, manual redirect checks, timeouts, capped reads | Replay/forward/rules are classic SSRF vectors |
| Automation | Mongo-backed queue with atomic claim, backoff, dead-letter | Durability and no double execution across workers |
| Live updates | SSE with event ids + `Last-Event-ID` resume | Simpler than WebSockets, and the CLI reuses the same stream |
| Privacy | Redaction before persistence/broadcast | Secrets never reach DB, SSE or exports |
| Testing | `mongodb-memory-server` for real-DB tests | Index/TTL/atomic-update behaviour is actually tested |

**About the name:** "Hooksmith" is also used by unrelated libraries (a Ruby gem and a Rust crate for *processing* webhooks inside apps). Your repo description should read "self-hostable webhook inspector, simulator & replay tool (MERN)" so nobody confuses them.

---

## Appendix A: Claude Code Assets to Create in M0

**`.claude/commands/milestone.md`**
```
Read PROJECT_SPEC.md section 7 and docs/PROGRESS.md. Identify the next unfinished milestone: $ARGUMENTS.
Present a plan only: files to touch, tests to write, commit sequence from section 8. Wait for approval before coding.
```
**`.claude/commands/commit.md`**
```
Run git status and git diff --staged (stage logically related files if none staged). Use the exact commit message from
PROJECT_SPEC.md section 8 if it matches the change, otherwise write a Conventional Commit. Never commit failing tests, .env, or secrets.
```
**`.claude/commands/review.md`**
```
Review the current git diff for: unhandled async errors, missing validation, SSRF/ReDoS/prototype-pollution risks, over-complex React state,
missing tests. Output only concrete issues with file:line and a suggested fix. No praise, no summaries.
```
**`.claude/commands/bug.md`**
```
Bug: $ARGUMENTS. Reproduce first (write a failing test). Find root cause (don't patch symptoms). Fix minimally. Confirm the test passes.
Append an entry to docs/BUGS.md (symptom, root cause, fix, test, commit). Commit as fix(scope): ...
```
**`.claude/commands/progress.md`**
```
Update docs/PROGRESS.md: done, in progress, next, known limitations. Keep under 30 lines.
```
**`.claude/agents/reviewer.md`**
```
---
name: reviewer
description: Skeptical senior reviewer for security and maintainability. Use after each milestone.
tools: Read, Grep, Glob, Bash
---
You review code you did not write. Check architecture layering, error handling, validation, security (SSRF, injection, XSS, timing attacks),
test quality (do tests actually fail when behavior breaks?), and readability. Report findings as a prioritized list with file:line. Do not edit files.
```

## Appendix B: Kickoff Prompt (paste into Claude Code)

> Read PROJECT_SPEC.md and CLAUDE.md fully. Execute Milestone M0 only: initialize git, create the monorepo skeleton, tooling,
> the `.claude` commands/agent from Appendix A, docs stubs, `.env.example`, `.gitignore`, and LICENSE. Make the M0 commits exactly as listed in section 8.
> Present your plan first and wait for my approval. Do not start M1.
