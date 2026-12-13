# Hooksmith

[![CI](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml/badge.svg)](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A self-hostable webhook playground on the MERN stack.** Catch any HTTP request live over Server-Sent Events, script chaos and templated replies, trigger queued automation rules, verify signatures, and forward live traffic straight to `localhost` — with no signup or request caps.

**Live Demo:** https://hooksmith-black.vercel.app · **API & Swagger Docs:** https://hooksmith-api.onrender.com/api/docs

[Features](#2-features-and-functionality) · [Tech Stack](#3-technologies-used) · [Architecture](#4-application-architecture) · [Setup](#5-setup-and-installation) · [Run & CLI](#6-running-the-application) · [Screenshots](#7-screenshots-and-demonstration) · [AI & Code0](#8-ai-development-experience-code0) · [Limitations](#known-limitations)

---

## 1. Project Name and Description

Testing webhook integrations against external senders (Stripe, GitHub, Razorpay) is slow: you cannot inspect raw payloads easily, simulate `503` retries on demand, or reach `localhost` from a hosted debugger without opening firewall ports.

**Hooksmith** solves both sides on your own **MERN** stack (MongoDB, Express.js, React 18, Node.js): `/hook/:slug` captures every raw HTTP hit safely, `/api` drives live inspection, simulation, replay, and queued rules, and a zero-dependency Node **CLI** bridges live SSE events to `http://localhost:3000`.

| Prior Art (webhook.site Paid Plans)  | Hooksmith Answer                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 50-request / 1-week cap on free bins | Configurable per-bin retention (`10–5000` kept) & sliding expiry (`1h`, `1d`, `7d`, `30d`, `never`) |
| Custom URLs & CSV export gated       | Custom aliases (`/hook/<alias>`), tags/pins/notes, and free streamed JSON, CSV & HAR exports        |
| Workflows & retry queue profiles     | Declarative rules (`forward`, `http_request`, Slack/Discord `notify`, `respond`) + Mongo queue      |
| Localhost forwarding via CLI         | Zero-dependency `hooksmith listen <slug> --forward :3000` over SSE with `Last-Event-ID` resume      |
| Global variables & templates         | Masked write-only `{{vars.name}}`, starter templates, and safe `{{request.*}}` reply templates      |

---

## 2. Features and Functionality

**Capture, Live Inbox & Simulation**

- Captures any HTTP method, sub-path, headers, query, and body up to `1 MB` (`413` past limit), storing invalid JSON raw and binary payloads as base64 with atomic per-bin sequence numbers (`$inc`).
- Streams live hits, updates, clears, and automation jobs over Server-Sent Events (`/api/bins/:slug/stream`) with `Last-Event-ID` resume and automatic polling fallback.
- Shapes replies per bin: status, headers (CR/LF & framing rejected), CORS preflight (`204`), `Content-Security-Policy: sandbox`, jittered delays (`0–30 s`), **Hold & Respond** live manual reply (`listenSeconds` + countdown inspector), chaos modes (`failFirstN`, `failRatePct`, socket drop), and safe `{{ }}` templating.
- Monitors external HTTP endpoints on a schedule with expected status/keyword checks, transition-only Slack/Discord alerts, instant `check-now`, and live SSE state updates.

**Automation, Localhost CLI & Debugging**

- Evaluates declarative rules (no `eval`, `new Function`, or user regex) for conditional synchronous `respond` overrides or durable Mongo-queued `forward`, `http_request`, and Slack/Discord alerts with exponential backoff, per-rule concurrency/rate caps, dead-letter recovery, loop guards (`x-hooksmith-hops`), and rule re-run.
- Bridges hosted or local traffic cleanly to `localhost` via the zero-dependency CLI (`cli/bin.js listen`) or one-tab **Forward from this browser**.
- Includes recursive body/header diff viewer, shell-safe cURL generation (verified in `/bin/sh`), GitHub/Stripe/Razorpay/generic HMAC verification (`timingSafeEqual`), and scoped literal search.

**Privacy, Ownership & UX**

- Capability model with no accounts: bin `slug` grants read access; one-time 32-byte `X-Manage-Token` (hashed SHA-256 at rest) authorizes settings, replay, rules, clear, and `DELETE /api/bins/:slug`.
- Redacts sensitive headers and JSON/form `bodyPaths` on arrival (`[REDACTED]`) before saving or streaming, plus interactive landing walkthrough (`#how-it-works`), collapsible recent-bins sidebar, share links, and dark mode.

---

## 3. Technologies Used

- **MERN Stack:** **MongoDB 7 + Mongoose 9** (TTL expiry indexes, atomic `$inc` counters, `findOneAndUpdate` job locking), **Express 4**, **React 18 + React Router + Tailwind CSS 4**, and **Node.js 20+** (ESM).
- **Zero-Dependency Local CLI:** **Node 20 built-ins** (`fetch`, `node:perf_hooks`, `node:test`) in `cli/` for SSE streaming and hop-by-hop sanitized local forwarding.
- **Validation, Security & Docs:** **Zod 4** (`config/env.js` & route schemas), **Helmet**, **CORS**, **Pino**, **`swagger-ui-express`** (`/api/docs` + OpenAPI 3.0.3), fixed-window per-IP rate limits, `BLOCKED_IPS`, and DNS-pinned **`safeFetch`** against SSRF.
- **Testing & Infra:** **Jest + Supertest + `mongodb-memory-server`** (`814` backend tests, `93.36%` total stmts coverage), **Vitest + React Testing Library** (`421` frontend tests), **Node test runner** (`19` CLI tests), **Docker Compose + Nginx**, and **GitHub Actions** CI.

---

## 4. Application Architecture

```mermaid
flowchart LR
  Sender["Webhook sender<br/>(Stripe, GitHub, curl)"]
  CLI["@hooksmith/cli<br/>hooksmith listen --forward :3000"]
  subgraph Browser
    UI["React SPA<br/>pages → components → hooks"]
    APIC["src/api/ (sole fetch boundary)"]
    UI --> APIC
  end
  subgraph Backend["Node + Express API & Worker"]
    HOOK["/hook/:slug (express.raw)"]
    API["/api (zod + abuse guards + /api/docs)"]
    SVC["services/ (capture · chaos · rule<br/>queue · replay · diff · sig · stream)"]
    LIB["lib/ (safeFetch + pinned DNS · ssrfGuard<br/>templating · urlTemplate · rateLimiter)"]
    HOOK --> SVC
    API --> SVC
    SVC --> LIB
  end
  DB[("MongoDB<br/>bins · capturedrequests · jobs")]
  Target["Outbound Target / Local Dev App"]

  Sender -- "ANY /hook/:slug" --> HOOK
  APIC -- "JSON + X-Manage-Token" --> API
  API -. "SSE stream" .-> APIC
  API -. "SSE stream" .-> CLI
  CLI -- "localhost forward" --> Target
  SVC --> DB
  LIB -- "safeFetch only" --> Target
```

### Workspace Layout

| Workspace / Folder | Role                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- |
| `backend/`         | Express `/hook` + `/api` server (`routes → controllers → services → models`), seed CLI |
| `frontend/`        | React + Vite SPA (`pages/`, `components/`, `hooks/`, `api/`, `lib/`)                   |
| `cli/`             | Zero-dependency `@hooksmith/cli` (`bin.js listen`) for SSE-to-localhost forwarding     |
| `docs/`            | Technical specs, API docs, Mermaid diagrams, bug/decision logs, and Code0 evidence     |

### Detailed Documentation

Deep technical references live in `docs/` so this README stays focused:

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: Layer rules, Mermaid sequence diagrams (catch pipeline, SSE resume, job queue lifecycle), and CLI design.
- **[docs/API.md](docs/API.md)** & **[docs/openapi.yaml](docs/openapi.yaml)**: Complete endpoint reference with curl examples, rate limits, error codes, and OpenAPI 3.0.3 spec (`/api/docs`).
- **[docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md)** & **[docs/BUGS.md](docs/BUGS.md)**: 34 engineering trade-offs with proof tests and 23 test-first bug logs.
- **[cli/README.md](cli/README.md)** & **[docs/DEPLOY.md](docs/DEPLOY.md)**: CLI forwarding usage and Render + Vercel + Atlas deployment guide.
- **[docs/CODE0_LOG.md](docs/CODE0_LOG.md)**: Full Code0 session logs, verified checks, mutation tables, and false-positive audits.

---

## 5. Setup and Installation

**Prerequisites:** Node.js `>= 20` (Node `22+` recommended for Vite/Vitest) and Docker or MongoDB.

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm ci
cp .env.example .env
```

All startup variables (`MONGODB_URI`, `PORT`, `CORS_ORIGIN`, `ALLOW_PRIVATE_TARGETS`, rate limits, `BLOCKED_IPS`, `TRUST_PROXY`) are Zod-validated at boot in [env.js](backend/src/config/env.js); defaults work out of the box locally. See [.env.example](.env.example).

---

## 6. Running the Application

**Docker Compose (full stack + MongoDB + Nginx SSE proxy on `:8080`):**

```bash
docker compose up --build
docker compose exec -e NODE_ENV=development backend node scripts/seed.js   # optional demo data
```

**Manual local workspaces (`API :5000`, `UI :5173`):**

```bash
docker run -d --name hooksmith-mongo -p 27017:27017 mongo:7
npm run seed          # creates a demo bin, starter rule & signed sample webhooks
npm run dev
```

Open **http://localhost:5173** (or follow the **How it works** guide on the landing page), or forward a bin live to your local app:

```bash
node cli/bin.js listen <slug> --forward :3000 --server http://localhost:5000
```

Run tests, coverage gate (`>= 80%` on `services/` and `lib/`), lint, formatting, and production build:

```bash
npm test && npm run test:coverage -w backend
npm run lint && npm run format:check && npm run build -w frontend
```

---

## 7. Screenshots and Demonstration

| Code0 Graph & Layering                                        | Code0 Diff Plan Revision                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| ![Code0 Graph](docs/screenshots/code0/code-graph.png)         | ![Code0 Diff Plan](docs/screenshots/code0/diff-3-revised-plan.png) |
| **Code0 Replay Tasks**                                        | **Code0 Task 4 Security Review**                                   |
| ![Code0 Tasks](docs/screenshots/code0/plans-tasks-3-done.png) | ![Code0 Task 4](docs/screenshots/code0/task4-review.png)           |

All 13 Code0 screenshots live in [docs/screenshots/code0/](docs/screenshots/code0/), and the interactive **How it works** walkthrough is live on `/` (`#how-it-works` and `/how-it-works`) in the web UI.

---

## 8. AI Development Experience (Code0)

**[Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0)** (Frigga's VS Code extension) was used alongside Claude Code under strict architecture, test-first, and verification rules ([CLAUDE.md](CLAUDE.md), [PROJECT_SPEC.md](PROJECT_SPEC.md)):

- **Plan-First & Graph Verification:** Used Code0's **Plans & Tasks**, **Code Graph**, and **Functions** views to review design gaps before code existed and verify dependency boundaries (`routes → controllers → services → models`).
- **Independent Audits & Mutation Checks:** Every Code0 output was tested against real in-memory `mongod`, checked file-by-file, challenged with deliberate fault injections (mutations), and audited for false positives — catching 6 inaccurate pipeline references, prototype/recursion risks in `diffService`, and a real TOCTOU DNS-rebinding hole in `safeFetch`.

---

## 9. Specific Code0 Development Tasks

| #   | Task                                                           | What Code0 Did                                                  | What I Independently Verified & Outcome                                                                                      |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Understand Capture Flow** (`hookRoutes` → `captureService`)  | Produced pipeline table, Mermaid flowchart, **Graph/Functions** | Caught 6 wrong references via runtime trace logs; fixed mid-request deletion crash test-first (`3f9e44a`).                   |
| 2   | **`diffService.js`** (recursive JSON diff)                     | Proposed plan, wrote 24 tests first, then service               | Rejected crash-prone `JSON.stringify` depth check & `__proto__` gap before build; 4/4 mutations caught (`a682486`).          |
| 3   | **`replayService.js`** (timeout + hop-by-hop strip)            | 3-task plan, 24 tests, `safeFetch`-backed replay + history      | Verified `ECONNREFUSED` (9 ms) & `TIMEOUT` (10 s) locally; 3 mutations flagged redundant header layer (`f33c9d3`).           |
| 4   | **Security Review** (`safeFetch`, `ssrfGuard`, `queueService`) | Reported 13 findings (`SSRF-1..5`, `SF-1..4`, `QS-1..6`)        | Proved DNS rebinding TOCTOU + `releaseDeferredJob` lock guard (`6755b80`); disproved false positives with tests (`46841da`). |
| 5   | **Catcher Integration Scaffold** (`hook.integration.test.js`)  | Generated 13 integration tests across capture, chaos & pruning  | Fixed syntax/import slips; ran all 115 backend tests and verified 3/3 failure mutations (`d84545b`).                         |

Full transcripts, mutation tables, and false-positive analyses are in [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

---

## Known Limitations

- **Single-process state:** SSE pub/sub (`eventHub`), held-connection counters, and rate-limit buckets live in process memory; horizontal scaling requires Redis pub/sub and shared counters.
- **Per-IP rate limits & exact IP blocks:** IPv6 `/64` rotation or shared NAT affects per-IP windows, and `BLOCKED_IPS` takes exact addresses only (reloaded on restart).
- **Bearer-token ownership:** Losing a bin's `manageToken` forfeits edit/delete rights (no accounts or token rotation yet).
- **At-least-once queued actions:** Crashed worker locks recover after 60 s and retry; webhook targets for async rules should be idempotent.
- **More details:** Full list (hosted sleep behavior, CSP/XSS constraints, UTF-8 verify caveats) in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

---

## License

MIT, see [LICENSE](LICENSE).
