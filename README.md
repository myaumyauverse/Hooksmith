# Hooksmith

[![CI](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml/badge.svg)](https://github.com/myaumyauverse/Hooksmith/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A self-hostable webhook inspector, simulator, and replay studio on the MERN stack.** Catch any HTTP request live over Server-Sent Events, shape custom/chaos/held replies, run queued automation rules, verify signatures, and bridge traffic straight to `localhost` — with no signup or request caps.

**Live Demo:** https://hooksmith-black.vercel.app · **Swagger API Docs:** https://hooksmith-api.onrender.com/api/docs

![Hooksmith live browser walkthrough](docs/screenshots/app/hooksmith-demo.gif)

[Features](#features) · [Tech Stack](#tech-stack) · [Architecture](#architecture) · [Setup & Run](#setup-and-run) · [Screenshots](#screenshots) · [AI & Code0](#ai-development-code0) · [Limitations](#known-limitations)

---

## Overview

Testing webhook integrations (Stripe, GitHub, Razorpay, Shopify, Slack) against local servers is slow: inspecting raw payloads is awkward, triggering `503` retries or latency spikes on demand is hard, and hosted debuggers cannot reach `localhost` without tunneling.

Hooksmith gives you an instant `/hook/:slug` endpoint backed by MongoDB, Express, React 18, and Node.js. Every hit arrives live in the browser over SSE while a zero-dependency Node CLI bridges traffic cleanly to `http://localhost:3000`.

---

## Features

- **Live Capture & Reply Simulation:** Accepts any HTTP method, sub-path, headers, query, or body up to `1 MB` (binary stored as base64). Simulate status codes, headers, CORS preflights, jittered delays (`0–30s`), `failFirstN`/`failRatePct`/socket-drop chaos, safe `{{request.*}}` templates, and **Hold & Respond** (`listenSeconds` up to `30s` with manual live answers).
- **Debug, Rules & Monitoring:** SSRF-guarded request replay (`safeFetch` with pinned DNS), node-level JSON/header diff, constant-time HMAC signature checks (`timingSafeEqual`), POSIX-safe `Copy as cURL`, declarative rules (conditional `respond` overrides or Mongo-queued `forward`, `http_request`, and Slack/Discord alerts), and scheduled endpoint uptime monitors with transition alerts.
- **Localhost CLI, Export & Privacy:** Zero-dependency `cli/bin.js listen <slug> --forward :3000` over SSE with `Last-Event-ID` resume, browser-side forwarding, ingest-time header/body redaction, configurable retention (`10–5,000` requests, `1h–30d` or `never`), and free streamed JSON, CSV, and HAR exports.

---

## Tech Stack

- **Backend:** Node.js 20+ (ESM), Express 4, MongoDB 7 + Mongoose 9, Zod 4, Pino, `swagger-ui-express`
- **Frontend:** React 18, Vite, React Router 6, Tailwind CSS v4 (semantic dark/light design tokens, local IBM Plex Sans & JetBrains Mono fonts)
- **CLI:** Node 20 built-ins only (`cli/`) with zero third-party runtime dependencies
- **Verification & Infra:** Jest + Supertest + `mongodb-memory-server` (`814` backend tests), Vitest + RTL (`450` frontend tests), Node test runner (`19` CLI tests), headless Chrome E2E (`npm run test:e2e`), Docker Compose + Nginx, GitHub Actions CI

---

## Architecture

- `backend/` — Express `/hook` catcher + `/api` REST/SSE server (`routes → controllers → services → models`) and background worker/scheduler
- `frontend/` — React SPA (`pages/`, `components/`, `hooks/`, `api/`, `lib/`) with self-hosted styling and all API calls isolated in `src/api/`
- `cli/` — `@hooksmith/cli` local SSE forwarder (`bin.js listen`)
- `docs/` — [ARCHITECTURE.md](docs/ARCHITECTURE.md) (Mermaid sequence diagrams), [API.md](docs/API.md), [openapi.yaml](docs/openapi.yaml), [DEPLOY.md](docs/DEPLOY.md), [PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md), [BUGS.md](docs/BUGS.md), and [CODE0_LOG.md](docs/CODE0_LOG.md)

---

## Setup and Run

**Prerequisites:** Node.js `>= 20` (`22+` recommended for Vite/Vitest) and Docker or MongoDB.

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm ci
cp .env.example .env
```

**Run with Docker Compose (Mongo 7 + API + Nginx UI on `:8080`):**

```bash
docker compose up --build
```

**Or run workspaces locally (`API :5000`, `UI :5173`):**

```bash
docker run -d --name hooksmith-mongo -p 27017:27017 mongo:7
npm run seed          # optional demo bin & signed sample webhooks
npm run dev
```

Forward a bin live to your local app:

```bash
node cli/bin.js listen <slug> --forward :3000 --server http://localhost:5000
```

Run tests, coverage, lint, formatting, and production build:

```bash
npm test && npm run test:coverage -w backend
npm run test:e2e
npm run lint && npm run format:check && npm run build -w frontend
```

---

## Screenshots

|                                               Bin Workspace & Inspector                                                |                                              6-Step Interactive Guided Tour                                              |
| :--------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------: |
|     <img src="docs/screenshots/app/dark-workspace.png" alt="Hooksmith bin workspace and inspector" width="420" />      |         <img src="docs/screenshots/app/dark-tour.png" alt="Hooksmith interactive spotlight tour" width="420" />          |
|                                                 **Response Simulator**                                                 |                                                 **Request Diff Compare**                                                 |
|   <img src="docs/screenshots/app/dark-response-modal.png" alt="Hooksmith response template simulator" width="420" />   |       <img src="docs/screenshots/app/dark-compare.png" alt="Hooksmith JSON and header diff compare" width="420" />       |
|                                           **Automation Rules & Queue Sheet**                                           |                                               **How It Works Walkthrough**                                               |
|  <img src="docs/screenshots/app/dark-rules-sheet.png" alt="Hooksmith automation rules and queue sheet" width="420" />  |      <img src="docs/screenshots/app/dark-how-it-works.png" alt="Hooksmith How it works walkthrough" width="420" />       |
|                                              **Mobile Workspace (Dark)**                                               |                                             **Mobile Landing (Light Theme)**                                             |
| <img src="docs/screenshots/app/dark-workspace-mobile.png" alt="Hooksmith mobile workspace in dark mode" width="220" /> | <img src="docs/screenshots/app/light-landing-phone.png" alt="Hooksmith mobile landing page in light mode" width="220" /> |

---

## AI Development (Code0)

**[Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0)** was used alongside Claude under strict plan-first, test-first, and verification rules ([CLAUDE.md](CLAUDE.md), [PROJECT_SPEC.md](PROJECT_SPEC.md)) across 5 logged engineering tasks:

1. **Task 1 — Capture pipeline tracing (`hookRoutes → captureService`):** Mapped middleware order and atomic `seq` with **Code Graph** & **Functions**, verified every file:line reference against source, and fixed a mid-request bin-deletion `TypeError` crash test-first (`3f9e44a`).
2. **Task 2 — Recursive JSON & header diff (`diffService.js`):** Reviewed Code0's plan to fix deep-recursion `JSON.stringify` risk and `__proto__` lookups before code generation, then verified 24 unit tests with fault-injection mutations (`a682486`).
3. **Task 3 — Outbound HTTP replay (`replayService.js`):** Built SSRF-guarded replay with bounded 50-entry `$slice` history and header sanitization (`24` unit tests + mutation checks covering `TIMEOUT`, `ECONNREFUSED`, and history bounds, `f33c9d3`).
4. **Task 4 — Security & concurrency review (`safeFetch`, `ssrfGuard`, `queueService`):** Filtered false positives against Zod/body caps and confirmed + fixed two real issues: DNS-rebinding TOCTOU pinning via Node `http`/`https` lookup callback and lock-ownership filtering in `releaseDeferredJob` (`6755b80`).
5. **Task 5 — Integration test scaffolding (`hook.integration.test.js`):** Prompted Jest ESM + Supertest integration coverage across HTTP methods, malformed JSON, 1 MB `413` caps, atomic `seq`, and pruning; corrected generated routing mistakes and verified with mutations (`d84545b`).

Full session logs, mutation checks, and all 13 Code0 IDE captures live in [docs/CODE0_LOG.md](docs/CODE0_LOG.md) and [docs/screenshots/code0/](docs/screenshots/code0/).

---

## Known Limitations

- **Single-process in-memory state:** SSE pub/sub (`eventHub`), held-connection counters, and rate-limit buckets are per-instance; multi-instance scaling requires shared Redis state.
- **Capability ownership:** `X-Manage-Token` is hashed at rest; losing the creating browser's key forfeits edit/delete rights (no accounts or token rotation yet).
- **At-least-once jobs:** Crashed async rule locks recover after 60s; outbound webhook targets should be idempotent.
- **Full details:** See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

---

## License

MIT — see [LICENSE](LICENSE).
