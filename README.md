# Hooksmith

A self-hostable webhook playground built on the MERN stack. Create a bin, point any webhook at its URL, and watch requests arrive live. Then script the reply, break it on purpose, replay it to your app, compare two deliveries, check the signature and copy it as cURL.

- **App:** https://hooksmith-black.vercel.app
- **API and hook URLs:** https://hooksmith-api.onrender.com (free tier: sleeps when idle, so the first request can take ~1 minute)

![Hooksmith workspace](docs/screenshots/app/workspace.png)

## The problem

Webhook integrations (Stripe, GitHub, Razorpay, your own services) are hard to develop against. The sender is someone else's server, it fires only when something real happens, and you cannot see what it sent, make it retry, or make your endpoint fail on purpose. Hosted inspectors exist, but history, custom responses, replay and failure simulation are usually behind a paid plan, and your payloads (often with customer data) live on someone else's server.

Hooksmith is one small app you can run yourself:

1. **Capture**: open the app, get a URL, send anything to it, watch it arrive live.
2. **Inspect**: method, path, query, headers, parsed or raw body, size, sender IP, signature check.
3. **Respond**: choose the status, headers and body, add a delay, or fill the body from the request with `{{ }}` placeholders.
4. **Break it**: fail the first N hits, fail a percentage, or drop the connection, to test the sender's retry logic.
5. **Replay**: re-send a captured request to your app (e.g. `localhost:3000`), with header or body overrides.
6. **Compare**: diff two requests field by field.
7. **Verify and share**: HMAC signature checks (GitHub, Stripe, generic) and "Copy as cURL".

## Features

| Area            | What you get                                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bins            | Random or custom slug (`/hook/my-shop`), no sign-up. A **manage token** shown once at creation proves ownership (stored hashed).                                                                                           |
| Capture         | Any method and sub-path, any content type up to 1MB. Malformed JSON is still stored (raw body kept, parsed view `null`). Binary bodies kept as base64. Atomic per-bin sequence numbers. Oldest requests pruned past a cap. |
| Live inbox      | Server-Sent Events with resume after reconnect (`Last-Event-ID`), heartbeats, and an automatic fallback to polling.                                                                                                        |
| Test webhooks   | One click drops a **signed** Stripe, GitHub or Razorpay sample into the inbox.                                                                                                                                             |
| Custom response | Status, content type, body, custom headers (header-injection safe), CORS with automatic preflight.                                                                                                                         |
| Delay           | 0–30s with ± jitter. Held connections are capped per bin and overall (`503` + `Retry-After`).                                                                                                                              |
| Chaos           | Fail the first N hits, fail X% of hits, or drop the connection.                                                                                                                                                            |
| Templating      | `{{request.body.id}}`, `{{request.headers.x-id}}`, `{{uuid}}`, `{{now}}`, `{{random.int 1 6}}` and more. No `eval`; prototype access blocked; output capped.                                                               |
| Replay          | Send a captured request to any URL with overrides, keep the last 50 results. SSRF-guarded (private IPs, IPv6 tricks, decimal/hex IPs, redirects).                                                                          |
| Diff            | Recursive body and header diff with dot paths (`data.object.amount: 999 → 1099`), shown as a colored tree.                                                                                                                 |
| Signatures      | GitHub `X-Hub-Signature-256`, Stripe `Stripe-Signature` (timestamp tolerance, several `v1`), generic HMAC (sha1/256/512, hex/base64, prefix). Constant-time compare. ✔/✘ badge per request.                                |
| cURL            | "Copy as cURL" with shell-safe quoting (tested by running the output in `/bin/sh`).                                                                                                                                        |

Screenshots:

| Live inbox and inspector                 | Response settings (chaos)                | Diff                                   | Signature check                                  |
| ---------------------------------------- | ---------------------------------------- | -------------------------------------- | ------------------------------------------------ |
| ![Inbox](docs/screenshots/app/inbox.png) | ![Chaos](docs/screenshots/app/chaos.png) | ![Diff](docs/screenshots/app/diff.png) | ![Signature](docs/screenshots/app/signature.png) |

## Tech stack

| Layer       | Technology                                                            | Used for                                                                                             |
| ----------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **M**ongoDB | MongoDB 7 / Atlas, **Mongoose 9**                                     | Bins and captured requests, TTL expiry, atomic counters, compound indexes                            |
| **E**xpress | **Express 4**, helmet, cors, **zod**                                  | REST API, the catch-all `/hook/:slug` endpoint, validation middleware, one central error handler     |
| **R**eact   | **React 18**, React Router, Vite, Tailwind CSS 4                      | Single-page UI; no UI kit                                                                            |
| **N**ode.js | **Node 20** (ESM)                                                     | Server runtime, `crypto` (HMAC, tokens), native `fetch` for replay                                   |
| Logging     | pino, pino-http                                                       | Structured logs, one line per request                                                                |
| Testing     | Jest, Supertest, mongodb-memory-server; Vitest, React Testing Library | Backend unit + integration tests against a real in-memory MongoDB; frontend component and hook tests |
| Quality     | ESLint 9, Prettier, Husky + lint-staged                               | Lint and format on every commit                                                                      |
| Hosting     | Vercel (UI), Render (API), MongoDB Atlas                              | Live demo                                                                                            |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
      UI[React SPA<br/>pages → components → hooks → api/]
    end
    Sender[Webhook sender<br/>Stripe, GitHub, curl] -->|ANY /hook/:slug| Hook
    UI -->|REST /api| API
    UI -.->|SSE /api/bins/:slug/stream| API
    subgraph Express["Node + Express"]
      Hook[hookRoutes → hookController]
      API[apiRoutes → validate zod → controllers]
      Services[services<br/>capture, response, chaos, replay,<br/>diff, signature, stream]
      Lib[lib<br/>parseBody, templating, ssrfGuard,<br/>safeFetch, curlBuilder, eventHub]
      Hook --> Services
      API --> Services
      Services --> Lib
    end
    Services --> Models[Mongoose models<br/>Bin, CapturedRequest]
    Models --> DB[(MongoDB)]
    Lib -->|replay only, via safeFetch| Target[Your app]
```

- **Layers:** `routes → controllers → services → models`. Controllers are a few lines of HTTP glue. Services hold the logic and know nothing about Express, so they are tested without HTTP. Pure helpers (diff, templating, SSRF guard, cURL quoting, signatures) live in `lib/` or services with their own unit tests.
- **Validation:** every route body, query and params goes through a zod schema in `validators/` (unknown keys rejected). Config is read once from `config/env.js`, also zod-validated; the server refuses to start on bad config.
- **Errors:** code throws `AppError(status, code, message)`; one `errorHandler` turns every error into `{ "error": { "code", "message", "details" } }`. The catcher never fails because of a bad body, template or target.
- **Data:** `Bin` (settings, hashed manage token, per-bin counter, TTL) and `CapturedRequest` (method, headers, raw and parsed body, response sent, signature result, replay history). Indexes: `{binSlug, seq}` unique, `{binSlug, receivedAt}`, TTL on `expiresAt`.
- **Frontend:** pages compose small components; state and side effects live in hooks (`useRequests`, `useReplay`, `useDiff`, …); all HTTP goes through `src/api/` with one error type. Request bodies are always rendered as text.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (catch pipeline and live-update sequence diagrams).

## Setup

Requirements: **Node 20+** and a **MongoDB** URI (local, Docker or Atlas).

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm install                 # installs backend and frontend (npm workspaces)
cp .env.example .env        # then set MONGODB_URI
```

No local MongoDB? Start one with Docker:

```bash
docker run -d --name hooksmith-mongo -p 27017:27017 mongo:7
```

Every variable is documented in [.env.example](.env.example) and validated at startup.

## Running

```bash
npm run dev                 # API on http://localhost:5000, UI on http://localhost:5173
```

Open http://localhost:5173, click **Create bin**, then send something to the hook URL:

```bash
curl -X POST 'http://localhost:5000/hook/<slug>/orders?source=test' \
  -H 'Content-Type: application/json' -d '{"order":{"id":42,"amount":999}}'
```

Or press **Send test webhook** for a signed Stripe, GitHub or Razorpay sample.

A short tour:

1. **Response**: set status `500`, then `curl` again and see the new status in the list.
2. **Response → Chaos**: "fail first 3", then send 4 requests: three `503`s, then your configured reply.
3. **Response → Template**: body `{"received": "{{request.body.order.id}}", "at": "{{now}}"}`.
4. **Signatures**: turn on, secret `whsec_hooksmith_demo`, send test webhooks: each shows **✔ sig**.
5. **Compare with…**: pick another request to see what changed.
6. **Replay**: send a request to `http://localhost:3000/webhook` (your app).
7. **Copy as cURL**: paste into a terminal to send it again.

| Command                     | What it does                               |
| --------------------------- | ------------------------------------------ |
| `npm run dev`               | Both apps with reload                      |
| `npm test`                  | Backend (Jest) and frontend (Vitest) tests |
| `npm run lint`              | ESLint                                     |
| `npm run format`            | Prettier                                   |
| `npm start -w backend`      | API in production mode                     |
| `npm run build -w frontend` | Static UI build                            |

Deploying your own copy: [docs/DEPLOY.md](docs/DEPLOY.md).

## API

Full reference with curl examples: [docs/API.md](docs/API.md).

| Method and path                           | Purpose                                                 | Manage token |
| ----------------------------------------- | ------------------------------------------------------- | ------------ |
| `POST /api/bins`                          | Create a bin (optional `alias`); returns the token once | —            |
| `GET /api/bins/:slug`                     | Bin settings (never the token or secrets)               | —            |
| `PATCH /api/bins/:slug`                   | Response, chaos, delay, templating, signature settings  | ✔            |
| `GET /api/bins/:slug/requests`            | Captured requests, newest first, cursor pagination      | —            |
| `DELETE /api/bins/:slug/requests`         | Clear the inbox                                         | ✔            |
| `GET /api/bins/:slug/stream`              | Live updates (SSE)                                      | —            |
| `POST /api/bins/:slug/test-webhook`       | Capture a signed sample                                 | —            |
| `POST /api/requests/:id/replay`           | Re-send to a URL                                        | ✔            |
| `GET /api/requests/diff?bin=&a=&b=`       | Diff two requests                                       | —            |
| `GET /api/requests/:id/curl?bin=`         | Request as a cURL command                               | —            |
| `POST /api/requests/:id/verify-signature` | Check a signature with a given secret                   | ✔            |
| `ANY /hook/:slug[/*]`                     | The webhook URL                                         | —            |
| `GET /api/health`                         | Liveness and database status                            | —            |

## Testing

```bash
npm test
```

- **Backend: 591 tests** (Jest + Supertest) against a real MongoDB started in memory (`mongodb-memory-server`), so queries, indexes and atomic updates are tested for real. Unit tests cover the pure logic; integration tests drive every endpoint over HTTP and check both the response and what was written to the database.
- **Frontend: 202 tests** (Vitest + React Testing Library) for components, hooks and pure helpers, including checks that hostile bodies render as text, not HTML.
- Tests go further than happy paths: shell-quoting cases run through a real `/bin/sh`; a real `curl` re-sends a signed webhook and the copy is checked byte for byte; SSRF bypass spellings; held-connection caps under concurrency; mutation checks on Code0's code (see below).
- Bugs found along the way are written up with their failing test first in [docs/BUGS.md](docs/BUGS.md).

## Design decisions

Each with the options considered and the test that proves it: [docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md). In short:

- **SSE, not WebSockets:** updates only flow one way; SSE works through plain HTTP, reconnects by itself and resumes with `Last-Event-ID`.
- **No accounts:** a bin's slug is its read secret and a manage token (hashed with SHA-256, compared in constant time) is its write secret. Read-only routes by request id also need the slug, because MongoDB ids are guessable.
- **SSRF policy:** every outbound request goes through one `safeFetch` that checks every resolved address and every redirect hop; private targets are blocked in production.
- **Safe templating:** a small scanner instead of a template engine, so a template can read the request but can never run code.
- **In-memory pub/sub:** simple and fast for one instance; the scale path (Redis or change streams) is documented.

## Known limitations

See [docs/LIMITATIONS.md](docs/LIMITATIONS.md). The main ones: single instance only (live updates and connection caps live in memory), the hosted API sleeps when idle, hosted replay cannot reach `localhost`, and a DNS-rebinding gap in the SSRF guard is documented with its fix path.

## AI development experience

Two AI tools were used, with every change reviewed and verified by me before it was committed.

**Code0 (CodeZero VS Code extension)** was used for 4 tasks: understanding a flow, two pieces of logic, and a test suite. Code0 drafted; I checked its plan before approving, ran the tests, and broke its code on purpose (mutation checks) to prove the tests catch real mistakes. Full write-ups, including what Code0 got wrong: [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

| #   | Task                                                            | How Code0 helped                                                                                                   | What I verified                                                                                                                                        | Outcome                                                                                                                 |
| --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | **Understand the capture flow** (`POST /hook/:slug` end to end) | Step table with file:line refs, a Mermaid flowchart, failure points; **Graph** and **Functions** views of the code | Checked every reference: 6 were wrong (a non-existent file, wrong middleware order, …). Confirmed the real order by logging each step                  | Corrected diagram in ARCHITECTURE.md; found a real bug (bin deleted mid-capture → 500), fixed with a failing test first |
| 2   | **`diffService.js`** (recursive JSON diff)                      | Plan in **Plans & Tasks**, then tests first, then code                                                             | Rejected its first plan: the depth guard could still throw, and `__proto__` keys were not handled. Wrote my own checks; 4 mutation checks, each caught | 24 + 6 tests, commit `a682486`                                                                                          |
| 3   | **`replayService.js`** (re-send a request)                      | Plan with 3 tasks, 24 tests, implementation                                                                        | Ran it against a dead port and a 15s-slow server; mutation checks found that one safety layer had no test of its own                                   | Commit `f33c9d3`                                                                                                        |
| 4   | **Catcher integration tests** (`hook.integration.test.js`)      | Scaffolded 13 tests                                                                                                | Fixed its mistakes (a regex instead of a template string, TypeScript in a JS file, a route that did not exist); 3 mutation checks                      | Commit `d84545b`                                                                                                        |

Screenshots of the Code0 views (Graph, Functions, Plans & Tasks, Git Tree) are in [docs/screenshots/code0/](docs/screenshots/code0/).

**Claude Code** was used for scaffolding and most implementation, inside rules I wrote first ([CLAUDE.md](CLAUDE.md), [PROJECT_SPEC.md](PROJECT_SPEC.md)): plan each milestone and wait for approval, tests with the logic, run tests and lint before every commit, and leave the Code0 files to me. I reviewed each plan and diff, and tested the app by hand in the browser.

## Roadmap

Planned and deliberately deferred (see [docs/BACKLOG.md](docs/BACKLOG.md)): search and filters, JSON/CSV/HAR export, configurable retention and redaction, share links, dark mode, rule-based automation with a retry queue, and a CLI that forwards webhooks to `localhost`.

## License

MIT, see [LICENSE](LICENSE).
