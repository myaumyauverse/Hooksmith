# Hooksmith

**A self-hostable webhook playground on the MERN stack.** Get a URL, point any webhook at it and watch requests arrive live. Then script the reply, break it on purpose, replay it to your own app, diff two deliveries, verify the signature and copy it as cURL.

**Live:** https://hooksmith-black.vercel.app · **API and hook URLs:** https://hooksmith-api.onrender.com (free tier: the first request after ~15 idle minutes takes about a minute while the server wakes)

**Contents:** [Description](#1-name-and-description) · [Features](#2-features) · [Technologies](#3-technologies) · [Architecture](#4-architecture) · [Setup](#5-setup-and-installation) · [Run](#6-run) · [Screenshots](#7-screenshots-and-demo) · [AI development](#8-ai-development-experience) · [AI tasks](#9-tasks-where-code0-was-used) · [Security](#security-design) · [Testing](#testing-strategy) · [Problem-solving log](#problem-solving-log) · [In numbers](#project-in-numbers) · [Known limitations](#known-limitations) · [Roadmap](#roadmap)

---

## 1. Name and description

**Hooksmith.** Webhook integrations are hard to build against. The sender is someone else's server (Stripe, GitHub, Razorpay, another team's service), it only fires when something real happens, and you can't see what it sent, make it send again, or make your endpoint fail on purpose to test its retries.

Hooksmith gives you a URL that catches anything, shows it live, and lets you control what the sender gets back:

| Step         | What you do                                 | What Hooksmith does                                                                                                 |
| ------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Capture**  | Point a webhook or `curl` at `/hook/<slug>` | Stores any method, path, query, headers and body (raw bytes kept, JSON/form parsed) and pushes it to the open inbox |
| **Inspect**  | Click a request                             | Body, headers, query, size, sender IP, response sent, signature result                                              |
| **Respond**  | Set status, headers, body                   | Answers every hit with it, optionally after a delay or with `{{ }}` values from the request                         |
| **Break it** | Turn on chaos                               | Fails the first N hits, fails X % of hits, or drops the connection                                                  |
| **Replay**   | Pick a target URL                           | Re-sends the captured request (with overrides) and records the result                                               |
| **Compare**  | Pick two requests                           | Field-by-field diff of bodies and headers                                                                           |
| **Verify**   | Enter the shared secret                     | Checks GitHub, Stripe or generic HMAC signatures                                                                    |
| **Share**    | Copy as cURL                                | A shell-safe command that sends the same request again                                                              |

**What it stores, stated plainly:**

- Every captured request is stored in **your** MongoDB (the hosted demo uses MongoDB Atlas). Requests and bins **expire after 7 days** (MongoDB TTL index), and the newest 1,000 requests per bin are kept.
- There are **no accounts**. A bin's slug lets you read it; a **manage token**, shown once when the bin is created and stored only as a SHA-256 hash, lets you change or clear it.
- Signature secrets are **write-only**: the API never returns them.

## 2. Features

**Capture**

- [x] Any HTTP method, any sub-path (`/hook/<slug>/orders/42`), any content type, up to 1 MB (larger → `413`, nothing stored)
- [x] Malformed JSON is still captured: the raw body is kept and the parsed view is `null`; binary bodies are stored as base64
- [x] Random 8-character slugs or a custom alias (3–32 lowercase letters, digits, hyphens; reserved names refused)
- [x] Atomic per-bin sequence numbers (`#1, #2, …`) even under concurrent hits
- [x] Oldest requests pruned automatically past 1,000 per bin
- [x] **Send test webhook**: one click drops a **signed** Stripe, GitHub or Razorpay sample into the inbox

**Live inbox**

- [x] Server-Sent Events: new requests appear without refreshing
- [x] Resume after a dropped connection (`Last-Event-ID`) with no gaps and no duplicates
- [x] Falls back to polling only when a stream can't work (blocked by a proxy, or the bin is gone)
- [x] Request list with method, path, status sent, chaos result, signature badge and relative time

**Respond**

- [x] Status code, content type, body, up to 20 custom headers (header injection and framing headers refused)
- [x] CORS on by default, with automatic preflight answers
- [x] Delay 0–30 s with ± jitter; held connections capped per bin and overall (`503` + `Retry-After`)
- [x] Templating: `{{request.body.order.id}}`, `{{request.headers.x-id}}`, `{{request.query.x}}`, `{{request.method}}`, `{{request.path}}`, `{{hit}}`, `{{uuid}}`, `{{now}}`, `{{timestamp}}`, `{{random.int 1 6}}`, with a live preview against the newest request

**Break it (chaos)**

- [x] Fail the first N hits after saving, fail a percentage of hits, or reset the connection
- [x] Each failed request is marked in the list with the reason

**Debug**

- [x] **Replay** to any URL (`localhost:3000` in development) with header and body overrides; the last 50 results are kept per request
- [x] **Compare**: recursive body and header diff with dot paths (`data.object.amount: 999 → 1099`), shown as a colored tree
- [x] **Signatures**: GitHub `X-Hub-Signature-256`, Stripe `Stripe-Signature` (5-minute tolerance, several `v1` values), generic HMAC (SHA-1/256/512, hex/base64, prefix), auto-detect; checked on arrival and on demand
- [x] **Copy as cURL** with shell-safe quoting

**Planned next** (see [Roadmap](#roadmap))

- [ ] Search and filters, tags and pins, JSON/CSV/HAR export, retention and redaction settings
- [ ] Playground UI: app shell, share links, JSON tree, dark mode

## 3. Technologies

| Tech                                    | Why                                                                                                                                                                                                                   |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MongoDB** + **Mongoose 9**            | Requests are documents with free-form headers and bodies. Used for TTL indexes (expiry), atomic `$inc` (sequence numbers), a unique compound index (no duplicate numbers), `$push` + `$slice` (capped replay history) |
| **Express 4**                           | Minimal HTTP layer. The webhook catcher reads raw bytes (`express.raw`), the API reads JSON (`express.json`, 256 KB)                                                                                                  |
| **React 18** + React Router             | Single-page UI built from small components, with state in hooks                                                                                                                                                       |
| **Node.js 20** (ESM)                    | `node:crypto` for HMAC, tokens and constant-time compares; native `fetch` for replay; long-lived responses for SSE                                                                                                    |
| Vite + Tailwind CSS 4                   | Fast dev server and build; consistent styling without a component library                                                                                                                                             |
| zod                                     | Validates every request body, query and param, and the environment at startup (unknown keys rejected)                                                                                                                 |
| helmet, cors                            | Secure default headers; the API only answers the app's own origin                                                                                                                                                     |
| pino, pino-http                         | Structured logs, one line per request                                                                                                                                                                                 |
| Jest, Supertest, mongodb-memory-server  | Backend unit and HTTP tests against a **real** MongoDB started in memory                                                                                                                                              |
| Vitest, React Testing Library           | Frontend component, hook and helper tests                                                                                                                                                                             |
| ESLint 9, Prettier, Husky + lint-staged | Lint and format every commit                                                                                                                                                                                          |
| Vercel, Render, MongoDB Atlas           | Hosting: static UI, Node API, database                                                                                                                                                                                |

No other runtime dependencies: diffing, templating, the SSRF guard, signatures and cURL quoting are written in the project and unit-tested.

## 4. Architecture

```mermaid
flowchart LR
  Sender["Webhook sender<br/>(Stripe, GitHub, curl)"]
  subgraph Browser
    UI["React SPA<br/>pages → components → hooks"]
    APIC["src/api/<br/>(only place that calls fetch)"]
    UI --> APIC
  end
  subgraph Node["Node + Express (Render)"]
    HOOK["/hook/:slug<br/>hookRoutes → hookController"]
    API["/api<br/>apiRoutes → zod validate → controllers"]
    SVC["services/<br/>capture · response · chaos · replay<br/>diff · signature · stream · bin · request"]
    LIB["lib/<br/>parseBody · templating · ssrfGuard · safeFetch<br/>curlBuilder · eventHub · heldConnections"]
    HOOK --> SVC
    API --> SVC
    SVC --> LIB
  end
  DB[("MongoDB Atlas<br/>bins · capturedrequests")]
  Target["Your app<br/>(replay target)"]
  Sender -- "ANY method" --> HOOK
  APIC -- "JSON" --> API
  API -. "SSE stream" .-> APIC
  SVC --> DB
  LIB -- "safeFetch only" --> Target
```

**Rules the code follows** (written down in [CLAUDE.md](CLAUDE.md) and [PROJECT_SPEC.md](PROJECT_SPEC.md) before any code):

- **Layers:** `routes → controllers → services → models`. Controllers are a few lines of HTTP glue; services hold the logic and never touch `req`/`res`, so they are tested without HTTP.
- **Validation:** every input goes through a zod schema in `validators/`. Config is read once from `config/env.js`, also zod-validated; nothing else reads `process.env`.
- **Errors:** code throws `AppError(status, code, message)`, async handlers are wrapped, and one `errorHandler` formats every error.
- **The catcher must never fail** because of a bad body, template or target.
- **All outbound HTTP** goes through `lib/safeFetch.js`.
- **Frontend:** components render, hooks hold state and effects, `src/api/` is the only place that calls `fetch`. Request data is always rendered as text, never `dangerouslySetInnerHTML`.

**Layout (npm workspaces):**

| Path                       | Responsibility                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `backend/src/config/`      | `env.js` (zod-validated settings), `db.js` (Mongo connection), `logger.js`          |
| `backend/src/routes/`      | `/api` (JSON, CORS) and `/hook` (raw body) mounted separately                       |
| `backend/src/middleware/`  | zod `validate`, manage-token checks, 404, central error handler                     |
| `backend/src/controllers/` | HTTP glue only                                                                      |
| `backend/src/services/`    | Business logic, framework-free                                                      |
| `backend/src/lib/`         | Pure helpers with unit tests                                                        |
| `backend/src/models/`      | Mongoose schemas and indexes                                                        |
| `backend/tests/`           | `unit/`, `integration/` (Supertest + in-memory MongoDB), `helpers/`                 |
| `frontend/src/`            | `pages/`, `components/`, `hooks/`, `api/`, `lib/`, each with tests next to the code |
| `docs/`                    | API reference, architecture, bugs, problem-solving log, limitations, Code0 log      |

### Key flows

**1. Catching a webhook** (`ALL /hook/:slug` and `/hook/:slug/*`)

```mermaid
sequenceDiagram
  participant S as Sender
  participant H as hookRoutes / hookController
  participant C as captureService
  participant M as MongoDB
  participant E as eventHub
  S->>H: POST /hook/my-shop/orders
  H->>M: findActiveBin (before reading the body)
  alt unknown or expired
    H-->>S: 404 BIN_NOT_FOUND
  end
  H->>H: express.raw (any type, ≤ 1 MB, else 413)
  alt CORS preflight
    H->>C: store (status 204)
    H-->>S: 204 + CORS headers (no chaos, no delay)
  end
  H->>M: $inc requestCount + chaos.hits (atomic)
  H->>H: chaosService.decide, computeDelay
  alt delayed and held-connection cap reached
    H->>C: store (status 503)
    H-->>S: 503 + Retry-After
  end
  H->>C: storeRequest
  C->>C: parseBody (never throws) + signature check on the raw bytes
  C->>M: CapturedRequest.create
  C->>E: publish (only if a stream is open)
  C->>M: prune oldest past the cap (errors logged, never fatal)
  H->>H: wait delay (stops if the sender hangs up)
  alt chaos: drop
    H-->>S: connection reset
  else
    H-->>S: configured or chaos status + body (templated)
  end
```

The request is stored **before** the delay and the response, so it shows in the inbox while the sender is still waiting, and a sender that gets an answer can trust it was saved. The only failure a capture can't avoid is MongoDB being down (500).

**2. Live inbox with resume**

```mermaid
sequenceDiagram
  participant UI as Browser (useRequests)
  participant API as streamController
  participant Hub as eventHub (in memory)
  participant DB as MongoDB
  UI->>API: GET /api/bins/:slug/requests?limit=50
  UI->>API: GET /api/bins/:slug/stream?lastEventId=<newest seq>
  API->>Hub: subscribe, hold live events
  API->>DB: requests with seq > lastEventId − 10, in batches
  API-->>UI: replayed events, then held events (no duplicates)
  loop every capture
    Hub-->>API: request event
    API-->>UI: id: seq · event: request
  end
  Note over API,UI: heartbeat every 25 s · retry: 3000 · browser resends Last-Event-ID on reconnect
```

**3. Replay without becoming an SSRF proxy**

```mermaid
sequenceDiagram
  participant UI as Browser
  participant R as replayService
  participant F as safeFetch
  participant G as ssrfGuard
  participant T as Target
  UI->>R: POST /api/requests/:id/replay {targetUrl} + X-Manage-Token
  R->>R: strip hop-by-hop headers, apply overrides
  R->>F: send (10 s budget for the whole exchange)
  loop each hop, at most 3 redirects
    F->>G: http/https only, no credentials, resolve DNS
    G-->>F: refuse if any address is private (prod)
    F->>T: request (redirect: manual)
  end
  F-->>R: status, headers, first 2 KB (stream cancelled after)
  R->>R: $push result, keep last 50
  R-->>UI: 200 {status, latencyMs, headers, bodySnippet, error}
```

**4. Signature check on arrival**

```mermaid
flowchart TD
  A[Captured raw bytes + headers] --> B{bin.signature.enabled?}
  B -- no --> Z["signature.checked = false"]
  B -- yes --> C{scheme}
  C -- auto --> D{"stripe-signature?<br/>x-hub-signature-256?<br/>x-razorpay-signature?"}
  D --> E
  C -- github / stripe / generic --> E["HMAC(secret, bytes)<br/>Stripe: HMAC(secret, t + '.' + bytes)"]
  E --> F["decode received signature strictly (hex/base64)"]
  F -- malformed --> X["valid: false, malformed_header"]
  F --> G{"same length?"}
  G -- no --> Y["valid: false, mismatch"]
  G -- yes --> H["crypto.timingSafeEqual"]
  H -- equal --> I{"Stripe timestamp within 300 s?"}
  I -- yes --> OK["valid: true ✔"]
  I -- no --> ST["valid: false, stale_timestamp"]
  H -- different --> Y
```

### Data model (MongoDB)

| Collection         | Fields (abridged)                                                                                                                                                                                                                                                                                                                                          | Indexes                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `bins`             | `slug`, `manageTokenHash` (never selected by default), `name`, `response {status, contentType, body, headers[], cors, templating, delayMs, jitterPct}`, `chaos {failFirstN, failRatePct, failStatus, dropConnection, hits}`, `signature {enabled, secret, scheme, header, algo, encoding, prefix}`, `retention {maxRequests}`, `requestCount`, `expiresAt` | unique `slug`; TTL `expiresAt`                                    |
| `capturedrequests` | `binSlug`, `seq`, `method`, `path`, `fullUrl`, `query`, `headers`, `contentType`, `rawBody`, `isBinary`, `parsedBody`, `sizeBytes`, `ip`, `responseStatus`, `responseLatencyMs`, `chaosTriggered`, `chaosReason`, `signature {checked, valid, reason, scheme}`, `replayHistory[≤50]`, `pinned`, `receivedAt`, `expiresAt`                                  | unique `{binSlug, seq}`; `{binSlug, receivedAt}`; TTL `expiresAt` |

- **Sequence numbers** come from one atomic `$inc` on the bin, so two simultaneous hits never get the same number; the unique `{binSlug, seq}` index is a backstop.
- **Pruning** finds the boundary request with one indexed query and deletes everything older in one `deleteMany`. Pinned requests are never pruned.
- **Partial updates** turn `{response: {status}}` into a dotted `$set` (`'response.status'`), so saving one field never overwrites the others.
- **Expiry** is per document (`expiresAt` + a TTL index with `expireAfterSeconds: 0`); reads also check `expiresAt`, because MongoDB's TTL sweep runs about once a minute.

### API

JSON routes are under `/api`. The manage token goes in the `X-Manage-Token` header, never in the URL. Full reference with curl examples: [docs/API.md](docs/API.md).

| Method | Path                                    | Token | Purpose                                                                    |
| ------ | --------------------------------------- | ----- | -------------------------------------------------------------------------- |
| GET    | `/api/health`                           | –     | `200` with DB up, `503` when MongoDB is unreachable                        |
| POST   | `/api/bins`                             | –     | Create a bin (optional `name`, `alias`). Returns the manage token **once** |
| GET    | `/api/bins/:slug`                       | –     | Settings, hook URL, `hasSecret` (never the token or the secret)            |
| PATCH  | `/api/bins/:slug`                       | ✔     | Partial update of `name`, `response.*`, `chaos.*`, `signature.*`           |
| GET    | `/api/bins/:slug/requests?limit&cursor` | –     | Newest first, cursor = `seq`                                               |
| DELETE | `/api/bins/:slug/requests`              | ✔     | Clear the inbox (open streams are told)                                    |
| GET    | `/api/bins/:slug/stream`                | –     | Server-Sent Events                                                         |
| POST   | `/api/bins/:slug/test-webhook`          | –     | Capture a signed Stripe/GitHub/Razorpay sample                             |
| POST   | `/api/requests/:id/replay`              | ✔     | Re-send to `targetUrl` with overrides                                      |
| GET    | `/api/requests/diff?bin&a&b`            | –     | Diff two requests of the same bin                                          |
| GET    | `/api/requests/:id/curl?bin`            | –     | The request as a cURL command                                              |
| POST   | `/api/requests/:id/verify-signature`    | ✔     | Check with a given secret/scheme; nothing saved                            |
| ANY    | `/hook/:slug[/*]`                       | –     | The webhook URL                                                            |

**Error shape (every API error):** `{ "error": { "code", "message", "details?" } }`

| Code                                                | HTTP | When                                                                     |
| --------------------------------------------------- | ---- | ------------------------------------------------------------------------ |
| `VALIDATION_ERROR`                                  | 400  | Bad body, query or params (unknown keys too); `details` lists each field |
| `INVALID_JSON`                                      | 400  | `/api` body is not valid JSON                                            |
| `MANAGE_TOKEN_REQUIRED`                             | 401  | No `X-Manage-Token`                                                      |
| `INVALID_MANAGE_TOKEN`                              | 403  | Token does not match this bin                                            |
| `BIN_NOT_FOUND` · `REQUEST_NOT_FOUND` · `NOT_FOUND` | 404  | Unknown or expired bin; request not in that bin; unknown route           |
| `ALIAS_TAKEN`                                       | 409  | Custom alias already used                                                |
| `PAYLOAD_TOO_LARGE`                                 | 413  | Captured body over 1 MB                                                  |
| `TOO_MANY_HELD_CONNECTIONS`                         | 503  | Delayed-response cap reached (`Retry-After: 5`)                          |
| `SLUG_EXHAUSTED`                                    | 503  | No free random slug after 5 tries                                        |
| `INTERNAL_ERROR`                                    | 500  | Anything unexpected (no stack traces in responses)                       |

A replay that gets no answer still returns `200` with `error.code` (`ECONNREFUSED`, `TIMEOUT`, `ENOTFOUND`, `BLOCKED_TARGET`, `BLOCKED_PORT`, `TOO_MANY_REDIRECTS`): the replay ran, and that is its result.

**Limits:** captured body 1 MB · `/api` body 256 KB · response body 100 KB · 20 custom headers · delay 30 s · held connections 200 overall, 20 per bin · replay 10 s and 2 KB read, 3 redirects, 50 results kept · 1,000 requests per bin · 7-day expiry · signature secret 256 chars.

## 5. Setup and installation

**Prerequisites:** Node 20 or newer, and a MongoDB (local, Docker or an Atlas URI).

```bash
git clone https://github.com/myaumyauverse/Hooksmith.git
cd Hooksmith
npm install                 # backend + frontend (npm workspaces)
cp .env.example .env
```

No MongoDB yet? Start one with Docker:

```bash
docker run -d --name hooksmith-mongo -p 27017:27017 mongo:7
```

`.env` keys (all validated at startup; the server refuses to start on bad values):

| Key                                                    | Default                               | Purpose                                                                      |
| ------------------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------- |
| `MONGODB_URI`                                          | `mongodb://127.0.0.1:27017/hooksmith` | Database                                                                     |
| `PORT`                                                 | `5000`                                | API port                                                                     |
| `CORS_ORIGIN`                                          | `http://localhost:5173`               | The UI's origin                                                              |
| `PUBLIC_BASE_URL`                                      | `http://localhost:5000`               | Used to build hook URLs and cURL commands                                    |
| `ALLOW_PRIVATE_TARGETS`                                | `true`                                | Replay to `localhost`/private IPs. Set `false` in production (SSRF)          |
| `BODY_LIMIT_BYTES`                                     | `1048576`                             | Max captured body                                                            |
| `MAX_HELD_CONNECTIONS`, `MAX_HELD_CONNECTIONS_PER_BIN` | `200`, `20`                           | Caps for delayed responses                                                   |
| `TRUST_PROXY`                                          | `0`                                   | Proxy hops in front of the API, so `req.ip` is the real sender (Render: `3`) |
| `LOG_LEVEL`, `SSE_HEARTBEAT_MS`                        | `info`, `25000`                       | Logging, stream keep-alive                                                   |
| `VITE_API_BASE_URL`                                    | empty                                 | Frontend build only: API origin when hosted separately                       |

Deploying your own copy (Vercel + Render + Atlas): [docs/DEPLOY.md](docs/DEPLOY.md).

## 6. Run

```bash
npm run dev                 # API on http://localhost:5000, UI on http://localhost:5173 (Vite proxies /api and /hook)
```

Open http://localhost:5173, click **Create bin**, then send something to its URL:

```bash
curl -X POST 'http://localhost:5000/hook/<slug>/orders?source=test' \
  -H 'Content-Type: application/json' -d '{"order":{"id":42,"amount":999}}'
```

Tests and checks:

```bash
npm test                    # backend (Jest, real in-memory MongoDB) + frontend (Vitest)
npm run lint                # ESLint
npm run format:check        # Prettier
```

| Command                     | What it does                       |
| --------------------------- | ---------------------------------- |
| `npm run dev`               | Both apps with reload              |
| `npm start -w backend`      | API without reload                 |
| `npm run build -w frontend` | Static UI build in `frontend/dist` |

## 7. Screenshots and demo

App screenshots will be added after the UI redesign (next milestone). Code0 screenshots from development are below.

|                                                                                                                           |                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![Code0 Graph](docs/screenshots/code0/code-graph.png) Code0 **Graph**: file dependencies, checked against the layer rules | ![Code0 Functions](docs/screenshots/code0/functions.png) Code0 **Functions**: features traced through files         |
| ![Code0 plan, first draft](docs/screenshots/code0/diff-1-plan.png) Code0's first plan for `diffService`                   | ![Code0 plan, revised](docs/screenshots/code0/diff-3-revised-plan.png) The plan after my review (two gaps fixed)    |
| ![Code0 report](docs/screenshots/code0/diff-5-report.png) Code0's report, listing every decision it made on its own       | ![Code0 Git Tree](docs/screenshots/code0/git-workspace.png) Code0 **Git Tree**: the Code0 commit and the M9 commits |

**60-second demo** (reproduce it by hand on the live URL):

| Time | Step                                                                                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Open the app and **Create bin**. Copy the hook URL.                                                                                 |
| 0:05 | `curl` it from a terminal (command above): the request appears in the inbox without a refresh.                                      |
| 0:12 | **Send test webhook** → Stripe. Open it: parsed body, headers, `stripe-signature`.                                                  |
| 0:18 | **Signatures** → on, secret `whsec_hooksmith_demo`. Send GitHub and Razorpay samples: both show **✔ sig**.                          |
| 0:25 | **Response** → status `500`, then **Chaos** → fail first 2. `curl` three times: `503`, `503`, then `500`.                           |
| 0:35 | **Response → Template**: body `{"got": "{{request.body.order.id}}", "hit": {{hit}}}`; the preview fills in from the newest request. |
| 0:42 | Select a request → **Compare with…** another one: changed values in amber, added in green, removed in red.                          |
| 0:50 | **Copy as cURL**, paste into a terminal: the same request arrives again.                                                            |
| 0:55 | **Replay** tab → `http://169.254.169.254/` on the hosted demo: refused with `BLOCKED_TARGET`.                                       |

## 8. AI development experience

Two AI tools were used. Neither wrote anything I didn't review, run and test.

**Code0** (Frigga's VS Code extension) was used for 4 logged tasks: understanding the capture flow, two services and a test suite. Its plan-first workflow (**Plans & Tasks**) was the most useful part: I could reject a plan before any code existed. Each write-up is in [docs/CODE0_LOG.md](docs/CODE0_LOG.md): what I asked, what it produced, what I checked, and what it got wrong.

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

**Claude Code** (Anthropic) was used for most implementation and scaffolding, inside rules I wrote first ([CLAUDE.md](CLAUDE.md), [PROJECT_SPEC.md](PROJECT_SPEC.md)): one milestone at a time, a plan approved before code, tests with or before logic, `npm test` and lint before every commit, Conventional Commits, and the Code0 files left to me. Problems it solved are logged with the options considered and the proving test in [docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md).

## 9. Tasks where Code0 was used

| #   | Task                            | What I asked                                                                                                                                   | How it helped                                                               | What I verified, and how                                                                                                                                                                   | Outcome                                                                                                                                                                                                  |
| --- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Understand the capture flow** | Explain what happens when `POST /hook/<slug>` arrives, with file:line for each step, as a Mermaid flowchart, plus what can make a capture fail | Step table, flowchart and failure points; **Graph** and **Functions** views | Checked every reference (6 wrong or incomplete). Added a temporary log at each step and ran a test to confirm the real order                                                               | Corrected diagram in [ARCHITECTURE.md](docs/ARCHITECTURE.md). Found a real bug (bin deleted mid-capture → 500 instead of 404): failing test first, fixed in `3f9e44a`, logged in [BUGS.md](docs/BUGS.md) |
| 2   | **`diffService.js`**            | Recursive diff of two requests with dot paths; handle `null`, type changes, array length changes; no libraries; unit tests                     | A plan, then 24 tests before the code, then the service                     | Rejected its first plan (depth guard could still throw; `__proto__` unhandled). Wrote 6 tests of my own without reading its tests. 4 mutations, each caught only by the tests meant for it | Adopted: `a682486`, my checks `2f8af28`. Dotted keys noted as an accepted limitation                                                                                                                     |
| 3   | **`replayService.js`**          | Re-send a captured request only through `safeFetch`, strip hop-by-hop headers, never throw, keep history                                       | A 3-task plan, 24 tests (written first), the service                        | Ran it against a dead port (`ECONNREFUSED` in 9 ms) and a 15 s server (`TIMEOUT` at 10 s). 3 mutations: two caught; one exposed a layer with no test of its own                            | Adopted: `f33c9d3`. The untested layer is kept on purpose (`safeFetch` strips the same headers) and recorded                                                                                             |
| 4   | **Catcher integration tests**   | Scaffold `hook.integration.test.js`: all methods, malformed JSON, empty body, 413, unknown slug, sub-path, seq order, pruning                  | 13 tests, no source changes                                                 | Fixed its errors (see above). `npm test` 115/115. 3 mutations (pruning off, `parseBody` throwing, path hard-coded), each caught by one test                                                | Adopted: `d84545b`. Noted gap: the 404 test checks only the status                                                                                                                                       |

## Security design

**Capability model, no accounts.** A bin's slug grants **read** (list, stream, inspect, diff, cURL). A 32-byte random **manage token** grants **write** (settings, clear, replay, verify). Only its SHA-256 hash is stored, and it is compared with `crypto.timingSafeEqual`.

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

| Threat                                                   | Mitigation                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server used as a proxy into private networks (SSRF)      | One outbound path (`safeFetch`): http/https only, no credentials in URLs, every DNS answer checked (IPv4 ranges, IPv6, IPv4-mapped/NAT64, decimal/hex/octal literals), every redirect hop re-checked, cross-origin redirects drop `Authorization`/`Cookie`; private targets blocked when `ALLOW_PRIVATE_TARGETS=false`; replay needs the manage token |
| Code execution through templates                         | No `eval`/`new Function`: a small scanner with fixed helper names; own-property lookups only, `__proto__`/`constructor`/`prototype` refused; output capped at 100 KB; never throws                                                                                                                                                                    |
| Prototype pollution through bodies                       | `JSON.parse` keeps `__proto__` as data; the diff and template code read own keys only (tested)                                                                                                                                                                                                                                                        |
| Header injection / response splitting                    | Custom header names must be HTTP tokens, values can't contain CR/LF/NUL, framing headers refused; content type checked against a strict pattern                                                                                                                                                                                                       |
| A bin's HTML response running script on the app's origin | Every hook response carries `Content-Security-Policy: sandbox` (found and fixed as a bug, see [BUGS.md](docs/BUGS.md))                                                                                                                                                                                                                                |
| XSS through captured data                                | Bodies, headers and diff values rendered as React text only; tests feed `<script>`/`<img onerror>` payloads and check no element is created                                                                                                                                                                                                           |
| Forged webhooks                                          | HMAC compared as bytes with `timingSafeEqual` behind a length check; strict hex/base64 decoding; Stripe timestamp tolerance                                                                                                                                                                                                                           |
| Shell injection through "Copy as cURL"                   | Every value single-quoted (`'` → `'\''`); tested by running the output in `/bin/sh`                                                                                                                                                                                                                                                                   |
| Reading other bins' requests by guessing ids             | Read routes by request id also require the bin's slug (ObjectIds are partly predictable)                                                                                                                                                                                                                                                              |
| Brute-forcing secrets                                    | `verify-signature` needs the manage token; secrets are write-only                                                                                                                                                                                                                                                                                     |
| Resource exhaustion                                      | 1 MB body limit (checked before buffering); unknown bins rejected before reading the body; held-connection caps with `503` + `Retry-After`; slots released exactly once, even on hang-up; replay timeout and 2 KB read                                                                                                                                |
| Faked sender IPs                                         | `TRUST_PROXY` is a fixed hop count, never `true`, so `X-Forwarded-For` can't be spoofed                                                                                                                                                                                                                                                               |
| Leaked config                                            | zod-validated env, `.env` git-ignored and excluded from Vercel uploads, no credentials in the repo                                                                                                                                                                                                                                                    |

## Testing strategy

No database mocks: backend integration tests run against a real `mongod` started by `mongodb-memory-server`, so indexes, atomic updates and TTL fields behave as in production.

| Layer                | What                                                                                                                                                                                                                                                                                                         | Tools                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Unit (backend)       | `parseBody`, templating safety, chaos decisions, delay/jitter, SSRF guard (every range and spelling), `safeFetch` (timeouts, endless bodies, redirects), diff (30 cases), signatures (valid, tampered, wrong secret, stale, malformed, several `v1`), cURL quoting, header rules, slugs, tokens, env parsing | Jest                                                         |
| Integration          | Every endpoint's success path and error codes over HTTP, and what was written to MongoDB; catcher with every method, malformed JSON, 413, chaos, delay, held-connection caps, hang-ups, preflight; SSE resume without gaps or duplicates; replay against a local server                                      | Jest, Supertest, mongodb-memory-server                       |
| Shell and end to end | Generated cURL commands run in `/bin/sh` with hostile input; the real `curl` re-sends a signed webhook and the copy is byte-identical and still verifies                                                                                                                                                     | Jest, `/bin/sh`, curl                                        |
| Frontend             | Components, hooks and helpers: forms and validation, live/polling fallback, replay, diff tree caps, signature badge, clipboard; hostile bodies render as text                                                                                                                                                | Vitest, React Testing Library                                |
| Mutation checks      | Code deliberately broken to prove a specific test fails (Code0 tasks 2–4, Task 1 runtime check)                                                                                                                                                                                                              | by hand, logged in [CODE0_LOG.md](docs/CODE0_LOG.md)         |
| Manual               | Browser click-through of the main flows; live checks on the hosted deploy (CORS, SSE across origins, replay to httpbin, SSRF targets refused)                                                                                                                                                                | [PROGRESS.md](docs/PROGRESS.md), [DEPLOY.md](docs/DEPLOY.md) |

Every bug found is fixed with a **failing test first**, then logged with its root cause in [docs/BUGS.md](docs/BUGS.md) (12 so far, e.g. a capture crashing when its bin was deleted mid-request, a bin's HTML response able to run script on the app origin, the hosted API recording the proxy's IP as every sender's).

## Problem-solving log

The hardest problems, each with the options considered, the decision, the proving test and the commit, are in [docs/PROBLEMS_SOLVED.md](docs/PROBLEMS_SOLVED.md). Among the 20 entries:

- Unique, ordered request numbers under concurrent webhooks
- Capturing any body without crashing
- Partial config updates that keep every other setting
- Releasing a held-connection slot exactly once, even when the caller hangs up
- Resuming a live stream without losing or repeating requests
- Falling back to polling only when live updates really cannot work
- Response templating that can read the request but never run code
- Replay without turning the server into an SSRF proxy, bounded in time and memory
- Hosting a long-running, stateful backend on free tiers
- Signature checks that don't leak through timing and match what providers really send
- "Copy as cURL" that is safe to paste, proven by a real shell

## Project in numbers

Counted on 2026-12-13 from the repository.

| What                                             | Count                 |
| ------------------------------------------------ | --------------------- |
| Backend tests (Jest)                             | 591, in 38 files      |
| Frontend tests (Vitest)                          | 202, in 26 files      |
| API endpoints                                    | 13, plus the catcher  |
| Bugs found, fixed test-first and logged          | 12                    |
| Code0 tasks logged with independent verification | 4                     |
| Runtime dependencies                             | backend 7, frontend 3 |
| Commits (Conventional Commits)                   | 107                   |

## Known limitations

Full list: [docs/LIMITATIONS.md](docs/LIMITATIONS.md). The main ones:

- **Single instance.** Live updates (in-memory pub/sub) and the held-connection caps live in one process. Scaling out needs Redis pub/sub or MongoDB change streams and a shared counter.
- **The hosted API sleeps** after ~15 idle minutes (Render free tier); a sender with a short timeout may give up on the first request.
- **Hosted replay can't reach `localhost`** (SSRF policy). Run Hooksmith locally to replay to your machine.
- **DNS rebinding:** `safeFetch` checks the addresses a host resolves to, then `fetch` resolves it again to connect. The fix (pin the checked IP) is planned for the security review.
- **A slug is a weak read secret:** random slugs are 8 hex characters (about 4.3 billion values), and there is no rate limiting yet.
- **Signature secrets are stored in plain text** in MongoDB (HMAC needs the secret itself); the API never returns them.
- **Losing the manage token means losing control** of the bin (no accounts, by design).
- Diffing two large bodies returns every unchanged leaf too, so the response can be large (the UI shows at most 2,000 entries, changes first). A key containing a dot looks like nesting in diff paths.
- The inbox shows the newest 50 requests (no "load more" yet). No search or export yet.

## Roadmap

Deliberately deferred to keep the core solid (see [docs/BACKLOG.md](docs/BACKLOG.md)):

1. **Search, export, retention and privacy:** server-side filters, tags and pins, JSON/CSV/HAR export (with CSV formula-injection protection), per-bin retention and expiry, redaction of secrets at ingest.
2. **Playground UI:** app shell with a bins sidebar, share links (view and edit), getting-started snippets, JSON tree, response presets, dark mode.
3. **Automation:** rule-based actions with a durable retry queue; a CLI that forwards webhooks to `localhost`.
4. **Hardening:** rate limits, a cap on open streams, IP pinning against DNS rebinding.

## License

MIT, see [LICENSE](LICENSE).
