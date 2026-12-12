# Hooksmith

[![CI](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml/badge.svg)](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A self-hostable webhook inspector, simulator, automation rules engine, and replay tool on the MERN stack.** Get an instant URL, stream requests live, script responses and failures, trigger durable queued workflows, verify signatures, diff deliveries, and forward webhooks cleanly to `localhost` — with no signup, no 50-request cap, and your data staying in your own MongoDB.

**Live demo:** https://hooksmith-black.vercel.app · **API & Hook origin:** https://hooksmith-api.onrender.com (free tier sleeps after ~15 idle minutes; Swagger UI at `/api/docs`)

**Contents:** [Description](#1-name-and-description) · [Prior art & gap analysis](#2-prior-art-and-whats-different) · [Features](#3-features) · [Technologies](#4-technologies) · [Architecture](#5-architecture) · [Setup & Docker](#6-setup-and-installation) · [Run & CLI](#7-run) · [Screenshots & demo](#8-screenshots-and-demo) · [AI development](#9-ai-development-experience) · [Code0 tasks](#10-tasks-where-code0-was-used) · [Security](#11-security-design) · [Testing](#12-testing-strategy) · [Problem-solving log](#13-problem-solving-log) · [In numbers](#14-project-in-numbers) · [FAQ & privacy](#15-faq-and-data-handling) · [Known limitations](#16-known-limitations) · [Roadmap](#17-roadmap)

---

## 1. Name and description

**Hooksmith.** Webhook integrations are slow to develop and test. The sender lives on someone else's infrastructure (Stripe, GitHub, Razorpay, another microservice), only triggers on real state changes, and hides how your code reacts to timeouts, `503` retries, malformed payloads, or signature mismatches.

Hooksmith gives you an instant URL that captures any HTTP hit and puts you in full control:

| Step         | What you do                                 | What Hooksmith does                                                                                                          |
| ------------ | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Capture**  | Point a webhook or `curl` at `/hook/<slug>` | Stores raw bytes, JSON/form parsed body, headers, and query; verifies HMAC signatures; redacts secrets; pushes live over SSE |
| **Inspect**  | Open a request                              | Pretty JSON tree, Raw/cURL views, metadata, annotations (tags/pin/note), free JSON/CSV/HAR export                            |
| **Simulate** | Configure response, delay, or chaos         | Custom status/headers/body, CORS preflights, jittered delay (0–30 s), `{{ }}` safe templating, failFirstN/failRate/drop      |
| **Automate** | Add declarative rules + `{{vars.*}}`        | Conditional synchronous `respond` overrides or durable Mongo-queued `forward`, `http_request`, and Slack/Discord alerts      |
| **Forward**  | Run `hooksmith listen` or Browser Forward   | Stream live webhooks directly to `http://localhost:3000` with zero dependencies or open firewall ports                       |
| **Compare**  | Select two deliveries or copy cURL          | Structural recursive diff tree (`diffService`) and shell-safe single-quoted cURL commands                                    |
| **Replay**   | Re-send one request to a public target      | Outbound `safeFetch` with DNS IP pinning, manual redirect checks, overrides, and capped 50-entry history                     |

---

## 2. Prior art and what's different

Hosted webhook inspectors such as **webhook.site**, **RequestBin**, and **Beeceptor** either cap free bins at low volumes/short lifetimes or lock automation workflows, global variables, CSV exports, custom retention, and localhost forwarding behind paid plans ($9–$69/month) while storing payloads on third-party servers.

Hooksmith provides the complete developer workflow out of the box with no accounts required:

| webhook.site feature                  | Their plan          | Hooksmith answer                                                                                                | Status |
| ------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------- | ------ |
| 50-request cap / 1-week expiry        | Paid to remove      | Configurable retention (`10–5000` requests/bin, expiry `1h`, `1d`, `7d`, `30d`, or `never`)                     | Done   |
| Custom URLs (`/yourname`)             | Paid                | Free custom alias at bin creation (`3–32` chars)                                                                | Done   |
| Export to CSV                         | Paid                | Free streamed JSON, CSV (with formula-injection neutralization), and HAR 1.2 export matching active filters     | Done   |
| Notes, counter, sort, mark read       | Free UI             | Tags, pins, searchable notes, `stored / kept` counter, asc/desc sort, unread tracking + mark all read           | Done   |
| Copy menu (hook URL, ID, cURL)        | Free UI             | Copy hook URL, slug, view link, `#manage=` edit link, sample cURL; keyboard-operable menu                       | Done   |
| XHR Redirect / Redirect Now           | Free UI             | **Forward from this browser** (tab auto-forward + "Forward now" with loop guard) + CLI for reliable tunneling   | Done   |
| Full REST API                         | Paid                | Full REST API documented in `docs/API.md` + OpenAPI 3 / Swagger UI at `/api/docs`; `X-Manage-Token` header auth | Done   |
| Custom Actions & Queued Workflows     | Paid                | Declarative rules (`eq`, `neq`, `contains`, `startsWith`, `exists`, `gt`, `lt`, `in`), Mongo queue + retries    | Done   |
| Replay workflows over past requests   | Paid                | One-click rule re-run over up to 200 recent matching requests with deduplicated `rerunKey`                      | Done   |
| Global Variables & Rule Templates     | Docs / Paid         | Write-only masked per-bin `{{vars.name}}` + built-in starter templates                                          | Done   |
| Localhost forwarding via CLI          | Paid                | Zero-dependency `@hooksmith/cli` (`hooksmith listen <slug> --forward :3000`) over SSE with `Last-Event-ID`      | Done   |
| Data-privacy controls                 | Paid / Options      | Ingest-time header & JSON/form body-path redaction (`[REDACTED]`) before DB save, stream, diff, or export       | Done   |
| Chaos simulation, diff, HMAC verifier | Partial / Not built | Built in: `failFirstN`, `failRatePct`, connection drop, recursive structural diff, Stripe/GitHub/Razorpay HMAC  | Done   |
| Token-creation & abuse rate limits    | Platform            | Per-IP catcher/API rate limits (`429` + `Retry-After`), daily bin limit (`20/day`), `BLOCKED_IPS`, stream caps  | Done   |
| Hold & Respond (`listen`) / Monitors  | API / Paid          | Planned stretch milestones (not claimed in v1.0)                                                                | M15–16 |
| Accounts, SAML SSO, Email/DNS hooks   | Enterprise          | Deliberately out of scope (capability-token model)                                                              | n/a    |

---

## 3. Features

**Capture & Live Inbox**

- Any HTTP method and sub-path (`/hook/<slug>/orders/42`), any content type up to 1 MB (`413` past limit); malformed JSON is kept raw and binary payloads are stored base64-encoded.
- Atomic per-bin sequence numbers (`#1, #2, …`) via `$inc` with unique `{binSlug, seq}` backstop.
- Real-time SSE inbox (`/api/bins/:slug/stream`) with 25 s heartbeat, `Last-Event-ID` replay resume (10-event overlap window), and polling fallback.
- Search by literal text, method, response status/class (`5xx`), date range, pinned flag, or tag (`503 SEARCH_TIMEOUT` 2 s query cap); free JSON/CSV/HAR export.
- **Send test webhook:** internal signed Stripe, GitHub, and Razorpay samples (zero outbound calls).

**Simulation & Templating**

- Configurable status, content type, up to 20 custom headers (CR/LF & framing headers refused), automatic CORS preflights (`204`), and `Content-Security-Policy: sandbox` on every hook response.
- Delay `0–30 s` with ± jitter and global + per-bin held-connection caps (`503` + `Retry-After: 5`).
- Chaos mode (`failFirstN`, `failRatePct`, `failStatus`, or socket reset) tracked per save.
- Safe `{{ }}` templating (`{{request.body.*}}`, `{{request.headers.*}}`, `{{request.query.*}}`, `{{hit}}`, `{{uuid}}`, `{{now}}`, `{{timestamp}}`, `{{random.int 1 6}}`, `{{vars.*}}`) with no `eval`, `new Function`, or user regex.

**Automation, CLI & Debugging**

- Declarative rules (up to 10/bin) with `respond` synchronous overrides and queued `forward`, `http_request`, and Slack/Discord/generic `notify` actions backed by MongoDB locking, per-rule concurrency + token-bucket limits, jittered exponential backoff, dead-letter + manual retry, and `x-hooksmith-hops` loop protection (`MAX_RULE_HOPS=3`).
- Rule re-run over up to 200 historical requests and write-only masked variables (`{{vars.name}}`).
- Zero-dependency `@hooksmith/cli` (`cli/bin.js listen`) streaming live requests via `fetch` to `http://localhost:3000` with reconnect resume and hop-by-hop header sanitization.
- Browser Forward (`Forward from this browser` + `Forward now`), recursive JSON/header diff viewer, shell-safe cURL export (tested in `/bin/sh`), and HMAC signature verification (GitHub, Stripe, Razorpay, generic).
- Collapsible recent-bins sidebar, dark mode theme, shareable view/edit links, accessible dialogs, and permanent bin deletion (`DELETE /api/bins/:slug`).

---

## 4. Technologies

| Tech                                       | Role                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **MongoDB 7 + Mongoose 9**                 | Request & job storage, TTL expiry indexes, atomic `$inc` counters, atomic `findOneAndUpdate` job locking |
| **Express 4**                              | Separate `/hook` (`express.raw`) and `/api` (`express.json`, CORS, rate limits, Swagger UI `/api/docs`)  |
| **React 18 + React Router + Tailwind 4**   | Componentized SPA (`pages/` → `components/` → `hooks/` → `api/`) built with Vite 8                       |
| **Node.js 20+ (ESM)**                      | `node:crypto` HMAC & `timingSafeEqual`, native `fetch`, SSE streams, zero-dep CLI (`cli/`)               |
| **zod 4**                                  | Request/query validation and fail-fast startup env schema (`backend/src/config/env.js`)                  |
| **helmet, cors, pino, pino-http**          | Security headers, API CORS origin enforcement, structured logging                                        |
| **swagger-ui-express**                     | Serves interactive OpenAPI 3.0.3 API docs at `/api/docs` from `docs/openapi.yaml`                        |
| **Jest, Supertest, mongodb-memory-server** | Backend unit & integration tests against real in-memory `mongod`                                         |
| **Vitest, React Testing Library**          | Frontend helper, hook, and component suites                                                              |
| **node:test**                              | Zero-dependency unit & local-server integration tests for `@hooksmith/cli`                               |
| **Docker Compose + Nginx**                 | Multi-container stack (`mongo:7`, `backend`, `frontend` Nginx SPA + unbuffered SSE proxy)                |
| **GitHub Actions, ESLint 9, Prettier**     | CI checks on Node 20 and 22, coverage threshold (≥ 80% on `services/` & `lib/`), pre-commit lint/format  |

---

## 5. Architecture

Full diagrams and details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  Sender["Webhook sender<br/>(Stripe, GitHub, curl)"]
  CLI["@hooksmith/cli<br/>hooksmith listen --forward :3000"]
  subgraph Browser
    UI["React SPA<br/>pages → components → hooks"]
    APIC["src/api/ (sole fetch boundary)"]
    UI --> APIC
  end
  subgraph Node["Node + Express API & Worker"]
    HOOK["/hook/:slug (express.raw)"]
    API["/api (zod + abuse guards + /api/docs)"]
    SVC["services/ (capture · response · chaos · rule<br/>queue · actionRunner · replay · diff · signature · stream)"]
    LIB["lib/ (parseBody · templating · urlTemplate · ssrfGuard<br/>safeFetch · jsonPath · rateLimiter · curlBuilder · eventHub)"]
    HOOK --> SVC
    API --> SVC
    SVC --> LIB
  end
  DB[("MongoDB<br/>bins · capturedrequests · jobs")]
  Target["Outbound Target / Local Dev App"]

  Sender -- "ANY /hook/:slug" --> HOOK
  APIC -- "JSON + X-Manage-Token" --> API
  API -. "SSE stream" .-> APIC
  API -. "SSE stream (Last-Event-ID)" .-> CLI
  CLI -- "http://localhost forwarding" --> Target
  SVC --> DB
  LIB -- "safeFetch (pinned DNS IP)" --> Target
```

**Workspace layout:**

| Path                       | Responsibility                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `backend/src/config/`      | `env.js` (sole `process.env` reader), `db.js`, `logger.js`                          |
| `backend/src/routes/`      | `/api` (JSON, abuse limits, `/api/docs`), `/hook` (raw bytes)                       |
| `backend/src/middleware/`  | `validate`, `requireManageToken`, `abuse` (rate limits, stream cap, IP block), 404  |
| `backend/src/controllers/` | Thin HTTP glue                                                                      |
| `backend/src/services/`    | Framework-free domain logic (`capture`, `rule`, `queue`, `actionRunner`, `diff`...) |
| `backend/src/lib/`         | Pure helpers (`ssrfGuard`, `safeFetch`, `templating`, `urlTemplate`, `rateLimiter`) |
| `backend/scripts/seed.js`  | Dev seed script (refuses `NODE_ENV=production`)                                     |
| `frontend/src/`            | `pages/`, `components/`, `hooks/`, `api/`, `lib/`                                   |
| `cli/`                     | Zero-dependency `@hooksmith/cli` (`bin.js`, `src/sseClient.js`, `src/forwarder.js`) |
| `docs/`                    | `openapi.yaml`, `API.md`, `ARCHITECTURE.md`, `BUGS.md`, `PROBLEMS_SOLVED.md`, etc.  |

---

## 6. Setup and installation

### Option A: Docker Compose (fastest)

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
docker compose up --build
```

- UI + reverse proxy: `http://localhost:8080`
- Swagger API Docs: `http://localhost:8080/api/docs`
- Optional dev sample seed (creates 1 bin, 1 starter rule, and Stripe/GitHub/Razorpay webhooks):

```bash
docker compose exec -e NODE_ENV=development backend node scripts/seed.js
```

### Option B: Manual local setup

Prerequisites: **Node.js >= 20** (Node 22+ for Vite/Vitest dev & build) and a MongoDB instance.

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm ci
cp .env.example .env
```

Optional MongoDB container + dev seed:

```bash
docker run -d --name hooksmith-mongo -p 27017:27017 mongo:7
npm run seed
```

**Environment variables (`.env.example`, validated by `backend/src/config/env.js`):**

| Key                                                    | Default                               | Purpose                                                      |
| ------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------ |
| `NODE_ENV`                                             | `development`                         | `development \| test \| production`                          |
| `PORT`                                                 | `5000`                                | Backend listen port                                          |
| `MONGODB_URI`                                          | `mongodb://127.0.0.1:27017/hooksmith` | MongoDB connection string                                    |
| `LOG_LEVEL`                                            | `info`                                | Pino log verbosity                                           |
| `CORS_ORIGIN`                                          | `http://localhost:5173`               | Allowed UI origin for `/api`                                 |
| `PUBLIC_BASE_URL`                                      | `http://localhost:5000`               | Public hook URL prefix (falls back to `RENDER_EXTERNAL_URL`) |
| `BODY_LIMIT_BYTES`                                     | `1048576`                             | Max captured webhook payload size (`1 MB`)                   |
| `MAX_HELD_CONNECTIONS`, `MAX_HELD_CONNECTIONS_PER_BIN` | `200`, `20`                           | Global / per-bin delayed connection caps                     |
| `ALLOW_PRIVATE_TARGETS`                                | `true` in dev, `false` in prod        | Allow replay/rule requests to localhost/private targets      |
| `MAX_REQUESTS_CEILING`                                 | `5000`                                | Upper bound on bin `retention.maxRequests`                   |
| `CLEANUP_INTERVAL_MS`, `SSE_HEARTBEAT_MS`              | `600000`, `25000`                     | Orphaned request cleanup interval; SSE keep-alive interval   |
| `TRUST_PROXY`                                          | `0`                                   | Reverse-proxy hop count (e.g. `1` behind Nginx, `3` Render)  |
| `RATE_LIMIT_HOOK_PER_MIN`, `RATE_LIMIT_API_PER_MIN`    | `120`, `300`                          | Per-IP limits (`0` disables; off by default in `test`)       |
| `BIN_CREATE_PER_DAY`, `MAX_STREAMS_PER_IP`             | `20`, `10`                            | Daily bin creation limit and concurrent SSE cap per IP       |
| `BLOCKED_IPS`                                          | empty                                 | Comma-separated exact IPv4/IPv6 deny list (`403 BLOCKED_IP`) |
| `VITE_API_BASE_URL`                                    | empty                                 | Frontend build-time API origin when UI and API are separated |

Hosted guide (Vercel + Render + Atlas): [docs/DEPLOY.md](docs/DEPLOY.md).

---

## 7. Run

```bash
npm run dev                 # API on :5000, UI on :5173 (Vite proxies /api and /hook)
```

Forward live webhooks from a hosted or local bin to your local app (`:3000`) with the zero-dependency CLI (details in [cli/README.md](cli/README.md)):

```bash
node cli/bin.js listen <slug> --forward :3000 --server http://localhost:5000 --path-prefix /webhooks
```

### API Overview

Full curl reference: [docs/API.md](docs/API.md) · Interactive Swagger UI: `http://localhost:5000/api/docs` · Spec: [docs/openapi.yaml](docs/openapi.yaml). Mutating/private endpoints take `X-Manage-Token`.

| Endpoint                                                    | Token | Purpose                                                                    |
| ----------------------------------------------------------- | ----- | -------------------------------------------------------------------------- |
| `ALL /hook/:slug[/*]`                                       | –     | Public webhook catcher                                                     |
| `GET /api/health`, `GET /api/docs`                          | –     | DB healthcheck; Swagger UI + `openapi.yaml`                                |
| `POST /api/bins`, `GET /api/bins/:slug`                     | –     | Create bin (returns one-time `manageToken`); read public bin config        |
| `PATCH /api/bins/:slug`, `DELETE /api/bins/:slug`           | ✔     | Partial config update (response, chaos, sig, retention, redaction); delete |
| `GET /api/bins/:slug/manage`                                | ✔     | Verify manage token (`204`, `Cache-Control: no-store`)                     |
| `POST /api/bins/:slug/test-webhook`                         | –     | Capture internal signed Stripe/GitHub/Razorpay sample                      |
| `GET /api/bins/:slug/requests`, `/export`, `/stream`        | –     | Scoped search/filter list, JSON/CSV/HAR export, SSE stream                 |
| `DELETE /api/bins/:slug/requests`                           | ✔     | Clear all bin requests                                                     |
| `PATCH` / `DELETE /api/requests/:id`                        | ✔     | Update tags/pin/note or delete one request                                 |
| `POST /api/requests/:id/replay`, `/verify-signature`        | ✔     | SSRF-guarded replay; on-demand HMAC verification                           |
| `GET /api/requests/:id/curl`, `/requests/diff`              | –     | cURL builder (`?bin=`), structural diff (`?bin=&a=&b=`)                    |
| `GET/POST/PATCH/DELETE /api/bins/:slug/rules`, `/rerun`     | ✔     | Automation rules CRUD and past-request re-run (`cap 200`)                  |
| `GET /api/bins/:slug/jobs`, `POST /api/jobs/:id/retry`      | ✔     | List queued/dead jobs; manual dead-letter retry                            |
| `GET/PATCH /api/bins/:slug/vars`, `GET /api/rule-templates` | ✔ / – | Write-only masked bin variables; starter rule templates                    |

---

## 8. Screenshots and demo

Code0 screenshots from development:

|                                                                                                                           |                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![Code0 Graph](docs/screenshots/code0/code-graph.png) Code0 **Graph**: file dependencies, checked against the layer rules | ![Code0 Functions](docs/screenshots/code0/functions.png) Code0 **Functions**: features traced through files         |
| ![Code0 plan, first draft](docs/screenshots/code0/diff-1-plan.png) Code0's first plan for `diffService`                   | ![Code0 plan, revised](docs/screenshots/code0/diff-3-revised-plan.png) The plan after review (two gaps fixed)       |
| ![Code0 report](docs/screenshots/code0/diff-5-report.png) Code0's report, listing every decision it made on its own       | ![Code0 Git Tree](docs/screenshots/code0/git-workspace.png) Code0 **Git Tree**: the Code0 commit and M9 commits     |
| ![Code0 Task 4 Review](docs/screenshots/code0/task4-review.png) Code0 **Task 4**: security review findings                | ![Code0 Task 4 Git](docs/screenshots/code0/task4-git-workspace.png) Code0 **Task 4**: DNS pinning & queue lock diff |

**2-minute demo walkthrough:**

1. Create a bin (or run `npm run seed`) and copy the `/hook/<slug>` URL.
2. Send a test webhook (Stripe) and inspect headers, parsed JSON, and signature status.
3. Configure chaos (`failFirstN: 2`, status `503`) and fire `curl` three times -> `503`, `503`, then configured `200`.
4. Select two requests -> **Compare with…** to view the diff tree, then **Copy as cURL** to resend byte-identically.
5. Add an automation rule (`body.type == 'invoice.payment_failed'` -> forward to a dead local port in dev) -> observe retries, `dead` state in the Jobs tab, then revive with **Retry**.
6. Run `node cli/bin.js listen <slug> --forward :3000` and confirm incoming hits stream to localhost in real time.

---

## 9. AI development experience

Two AI tools were used. Neither wrote anything I didn't review, run and test.

**Code0** (Frigga's VS Code extension) was used for logged tasks covering flow understanding, core services, test scaffolding, and security review. Its plan-first workflow (**Plans & Tasks**) was the most useful part: I could reject a plan before any code existed. Each write-up is in [docs/CODE0_LOG.md](docs/CODE0_LOG.md): what I asked, what it produced, what I checked, and what it got wrong.

**Where it helped:**

- **Graph** and **Functions** gave a correct picture of the layering (`routes → controllers → services → models`, nothing in `lib/` depending back on routes), which I used to check the architecture rules.
- For `diffService` and `replayService` it wrote tests before code, as asked, and listed every decision it made on its own in its final report.
- For the catcher tests it produced 13 integration tests that, after fixes, caught each mutation I tried.

**Where it fell short:**

- In the capture-flow explanation, 6 of its file:line claims were wrong or incomplete (a file that doesn't exist, the wrong middleware order, a failure mode that can't happen).
- Its first `diffService` plan had a depth guard that could still crash and didn't handle `__proto__` keys. I sent it back; it fixed both.
- The test scaffold took several rounds: a regex instead of a template string, TypeScript in a JavaScript file, a route that didn't exist, a module that didn't exist.
- Smaller quirks: a reused tab title made two different tasks look alike in its Tasks panel, and its provider label read "Claude (not found)" while it was working.

**How I verified everything:** reran `npm test`, `npm run lint` and the format check after every task; checked each file:line claim against the code; logged the real order of the capture pipeline at runtime; wrote my own test cases before reading Code0's; and **broke its code on purpose** (mutation checks). Each mutation had to make a specific test fail, and the tables are in the log.

**Claude Code** (Anthropic) and follow-up agent sessions worked inside explicit project rules ([CLAUDE.md](CLAUDE.md), [PROJECT_SPEC.md](PROJECT_SPEC.md)): one milestone at a time, tests with or before logic, `npm test` and lint before every commit, Conventional Commits, and Code0 tasks paused for human verification. Solutions and regressions are recorded in [docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md) and [docs/BUGS.md](docs/BUGS.md).

---

## 10. Tasks where Code0 was used

| #   | Task                                                                               | What Code0 did                                                           | What I verified → outcome                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Understand the capture flow** (`POST /hook/<slug>`, step by step with file:line) | Step table, flowchart, failure points; **Graph** and **Functions** views | 6 of its references were wrong; confirmed the real order with runtime logs. → Corrected [ARCHITECTURE.md](docs/ARCHITECTURE.md) diagram, and found a real bug (fixed test-first, `3f9e44a`) |
| 2   | **`diffService.js`** (recursive JSON diff)                                         | Plan, then 24 tests, then the service                                    | Sent back its first plan (crash-prone depth guard, `__proto__`); 6 tests of my own; 4 mutations, all caught. → Adopted, `a682486`                                                           |
| 3   | **`replayService.js`** (re-send a request safely)                                  | 3-task plan, 24 tests, the service                                       | Dead port and 15 s target checked by hand; 3 mutations, one exposed an untested layer. → Adopted, `f33c9d3`                                                                                 |
| 4   | **Security & concurrency review** (`safeFetch`, `ssrfGuard`, `queueService`)       | 13 findings table + repro snippets (`task4-review.png`)                  | Confirmed DNS rebinding TOCTOU (`safeFetch` pinned lookup fix) + `releaseDeferredJob` `ownedBy` guard; rejected false positives with tests (`6755b80`, `46841da`)                           |
| 5   | **Catcher integration tests**                                                      | 13 tests, after several fix rounds                                       | Fixed its errors; 115/115 pass; 3 mutations, each caught. → Adopted, `d84545b`                                                                                                              |

Full write-ups, including verified findings and rejected false positives: [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

---

## 11. Security design

**Capability model, no accounts.** A bin's slug grants read access; a 32-byte random `X-Manage-Token` grants write/replay/rule/variable privileges. Only the SHA-256 hash is stored and compared via `crypto.timingSafeEqual`.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant M as MongoDB
  B->>A: POST /api/bins {alias?}
  A->>A: token = randomBytes(32), hash = sha256(token)
  A->>M: insert {slug, manageTokenHash: hash}
  A-->>B: 201 {bin, manageToken} (only time it is sent)
  B->>B: keep {slug, token} in localStorage
  B->>A: PATCH /api/bins/:slug + X-Manage-Token
  A->>M: find bin (+manageTokenHash)
  A->>A: timingSafeEqual(sha256(given), stored)
  A-->>B: 200 / 401 no token / 403 wrong token
```

- **SSRF & DNS Rebinding:** All outbound requests flow through `lib/safeFetch.js`: HTTP/HTTPS only, credentials rejected, `ssrfGuard` checks every resolved DNS IP against loopback/private/link-local/NAT64/reserved ranges, pins validated IPs onto the HTTP(S) `lookup` callback to prevent TOCTOU DNS rebinding, enforces `redirect: 'manual'` (up to 3 hops re-checked), strips `Authorization`/`Cookie` cross-origin, and caps reads + timeouts.
- **No dynamic code execution / ReDoS:** Templating (`lib/templating.js`), rule matching (`ruleEngine.js`), and search filters (`q` literal regex escaping) avoid `eval`, `new Function`, and user-built regexes. Own-key checks block `__proto__`, `constructor`, and `prototype`.
- **URL template & loop protection:** Rule action URLs (`http_request`, `notify`) enforce fixed hosts (`lib/urlTemplate.js`), reject `/hook/` targets on `PUBLIC_BASE_URL`, and propagate `x-hooksmith-hops` up to `MAX_RULE_HOPS=3`.
- **XSS, header injection, CSV formulas & abuse:** Hook responses send `Content-Security-Policy: sandbox`; React renders untrusted payload values as text only; header names/values reject framing headers and CR/LF/NUL; CSV exports quote formula prefixes; fixed-window rate limits, daily bin caps, concurrent stream limits, and `BLOCKED_IPS` protect the service.

---

## 12. Testing strategy

No database mocks: backend integration suites run against a real in-memory `mongod` via `mongodb-memory-server`.

```bash
npm test                          # All 3 workspaces (backend + frontend + cli)
npm run test:coverage -w backend  # Backend coverage report + >=80% gate on services/ and lib/
npm run lint                      # ESLint 9 across the monorepo
npm run format:check              # Prettier formatting check
npm run build -w frontend         # Production Vite bundle check
```

GitHub Actions CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs backend + CLI tests on **Node 20**, and lint, Prettier check, backend coverage gate, frontend Vitest suite, CLI tests, and frontend Vite build on **Node 22**.

---

## 13. Problem-solving log

Every significant architectural trade-off and bug fix is recorded with alternatives considered and verifying tests/commands in [docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md) and [docs/BUGS.md](docs/BUGS.md). Highlights include:

- Atomic per-bin sequence counters (`$inc`) and out-of-order replay overlap in SSE resume
- DNS IP pinning via custom `node:http`/`https` `lookup` in `safeFetch`
- Lock-guarded atomic job claims (`ownedBy` checks) and token-bucket per-rule concurrency control
- Fixed-host URL template verification (`urlTemplate.js`) and loop prevention (`x-hooksmith-hops`)
- Shell-safe cURL quoting proven in `/bin/sh` and CSV formula-injection neutralization

---

## 14. Project in numbers

Measured directly from this repository (`npm test && npm run test:coverage -w backend`):

| Metric                                            | Count / Measurement                                                |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| Backend tests (Jest + Supertest + real MongoDB)   | `797` passed across `69` suites                                    |
| Backend `services/` + `lib/` coverage             | `94.97%` stmts · `86.82%` branches · `96.42%` fns · `96.84%` lines |
| Frontend tests (Vitest + React Testing Library)   | `414` passed across `61` files                                     |
| CLI tests (`node --test`, zero dependencies)      | `19` passed across `10` suites (`3` files)                         |
| Bugs caught, tested first, and logged (`BUGS.md`) | `23` entries                                                       |
| Documented problems solved (`PROBLEMS_SOLVED.md`) | `34` entries                                                       |
| Logged Code0 tasks (`CODE0_LOG.md`)               | `5` tasks (`13` screenshots)                                       |
| Runtime dependencies                              | backend `8`, frontend `3`, cli `0`                                 |

---

## 15. FAQ and data handling

- **Do I need an account or API key?** No. Creating a bin returns a capability `slug` (read access) and a one-time `manageToken` (`X-Manage-Token` header / `#manage=` URL fragment) stored only as a SHA-256 hash.
- **How long is webhook data retained?** By default bins and requests expire automatically after `7 days` via MongoDB TTL indexes, and bins retain up to `1,000` unpinned requests (`10–5000` configurable, expiry `1h`–`30d` or `never`). Deleting a bin removes all requests and jobs immediately.
- **How do I keep secrets out of stored payloads?** Configure **Privacy / Redaction** headers (`authorization`, `cookie`, `x-api-key`) and JSON/form `bodyPaths`; values are replaced with `[REDACTED]` on arrival before MongoDB persistence, SSE streaming, diffing, or exports.
- **How do I forward webhooks from a hosted Hooksmith server to my `localhost`?** Run `node cli/bin.js listen <slug> --forward http://localhost:3000 --server https://hooksmith-api.onrender.com` (no inbound firewall ports needed).

---

## 16. Known limitations

Full list: [docs/LIMITATIONS.md](docs/LIMITATIONS.md). Key trade-offs:

- **Single-process pub/sub & limits:** SSE hub, held-connection counters, and rate limiters live in process memory; multi-instance scaling needs Redis pub/sub and shared counters.
- **IPv6 & shared NAT rate limits:** Per-IP counters treat each address literally (`BLOCKED_IPS` uses exact IPs, no CIDR ranges).
- **Bearer-token ownership:** Losing a bin's `manageToken` permanently loses write/manage access; tokens cannot yet be rotated without recreating the bin.
- **At-least-once job delivery:** A crashed worker lock recovers after 60 s and retries; webhook targets for async actions should be idempotent.
- **In-browser forwarding limits:** Browser-tab forwarding requires the tab to remain open and CORS enabled on the target; use `@hooksmith/cli` for unrestricted local forwarding.

---

## 17. Roadmap

Tracked in [docs/BACKLOG.md](docs/BACKLOG.md):

- **M15 (Stretch):** Hold & Respond interactive mode (`response.listenSeconds` holding incoming requests pending manual reply via `POST /api/requests/:id/respond`).
- **M16 (Stretch):** Uptime monitors and scheduled checks with transition alerts.
- **Scale & auth enhancements:** Redis-backed pub/sub & distributed rate limiters, manage-token rotation, CIDR support in `BLOCKED_IPS`.

## License

MIT, see [LICENSE](LICENSE).
