# Progress

> Why this file exists: a quick snapshot of where the project stands, updated at the end of every milestone.

**Current scope:** core version, M0–M10, plus M8.5 (hosting) and M10.5 (playground UI + share links). Live: https://hooksmith-black.vercel.app M11–M16 deferred (see BACKLOG.md).

## Done

- **M0:** npm workspaces monorepo, ESLint 9 + Prettier, Husky + lint-staged, Claude Code commands + reviewer agent, docs stubs, `.env.example`, MIT license.
- **M1:** zod-validated `config/env.js`, pino, Mongo connection, `AppError`/`asyncHandler`/`errorHandler`, `Bin` + `CapturedRequest` models (per-document TTL), `GET /api/health`, graceful shutdown. Jest + `mongodb-memory-server`.
- **M2:** bins with manage token and custom aliases; tolerant `parseBody`; `ALL /hook/:slug(/*)` with atomic per-bin `seq`; request listing with seq cursor; clear inbox; 1MB → 413; per-bin cap pruning. Code0 Tasks 5 and 1 done.
- **M3 (v0.1.0 MVP):** Vite + React 18 + Tailwind v4 UI. `api/client.js` (one `ApiError` shape); Landing (create bin, optional alias, local history of slug + manage token); `/b/:slug` workspace with TopBar (copy URL), RequestList, RequestInspector (body/headers/query; bodies rendered as text only); toasts; `useRequests` polling every 2s (setTimeout chain, pauses on hidden tab, cleans up). `POST /api/bins/:slug/test-webhook` with signed Stripe/GitHub/Razorpay presets, captured internally (no outbound HTTP). Vite proxy for `/api` and `/hook`. Verified: 132 backend + 43 frontend tests at release; lint clean; full loop smoke-tested through the Vite proxy (create, curl, list, test webhooks, clear).

- **M3 review fixes (after v0.1.0):** stop polling missing bins (404), poll-error banner, live relative times, copy-failure toast, memoised manage token; tests for workspace page, `useBin`, `TopBar`, toasts. Now 132 backend + 64 frontend tests.
- **v0.1.1 (after manual browser test):** M3 click-through done in a real browser on Docker Mongo. Fixes from it: bin page retries after server errors (Retry button + every 5s), plain-language connection banner, one-line request logs with polls hidden, one-line message for a busy port. Now 142 backend + 70 frontend tests.
- **M4:** `PATCH /api/bins/:slug` (manage token; partial update of name and response status, content type and body via dotted-path `$set`); `responseService.buildResponse` (pure, safe fallback) used by the catcher, which now records the status it actually sent. `ResponseRulesModal` (Basic tab: status with quick picks, content type with suggestions, body as text), browser-side validation matching the server, server field errors shown per field; Response button in the top bar shows the current reply and is disabled without the manage token. Now 175 backend + 96 frontend tests.
- **M5:** custom response headers (validated against header injection; framing headers refused), CORS toggle with automatic preflight (`204`, captured, no chaos/delay); delay 0–30s with ±jitter, request stored before the wait; held-connection caps per bin and overall with `503` + `Retry-After`, slot released exactly once incl. caller hang-up; pure `chaosService.decide` (fail first N, failure rate, drop connection) with a `chaos.hits` counter that restarts on every chaos save; chaos metadata on requests. UI: Headers, Delay and Chaos tabs in the Response modal; response/chaos badges in the request list. Now 271 backend + 129 frontend tests.
- **M6:** live inbox over SSE: `GET /api/bins/:slug/stream` (`request` events with `id: seq`, `cleared`, 25s heartbeat, `retry: 3000`); in-memory `eventHub` fed by capture and clear; resume via `Last-Event-ID` header or `?lastEventId=`, replayed from MongoDB in batches, starting 10 seqs early to catch out-of-order saves; live events held during the replay, no duplicates; streams closed on hang-up and at shutdown. UI: `useRequests` loads one page then uses `EventSource`, merges by id; falls back to polling only when the stream never opens or is closed for good; no label while live, a quiet "Updates every few seconds" note in the list when polling. Smoke-tested through the Vite proxy. Now 312 backend + 146 frontend tests.
- **M7:** safe response templating: `lib/templating.js` (no eval; `{{request.body/headers/query/method/path}}`, `{{hit}}`, `uuid`, `now`, `timestamp`, `random.int [min max]`; own-property lookups only, `__proto__`/`constructor`/`prototype` blocked; output capped at 100KB; never throws). The catcher renders the body from the stored request when `response.templating` is on; chaos bodies are never templated. UI: Template tab with toggle, body editor and live preview of the newest request, using the same engine file. Now 345 backend + 148 frontend tests.
- **M8:** replay. `lib/ssrfGuard.js`: http/https only, no credentials; every DNS address checked; IPv4-mapped/NAT64 IPv6 and decimal/hex/octal literals caught; skipped when `ALLOW_PRIVATE_TARGETS`. `lib/safeFetch.js` is the one outbound path: manual redirects re-checked per hop, credentials dropped cross-origin, one 10s timeout, 2 KB streamed read, stable error codes, never throws. `replayService` (Code0 Task 3, written by the human): hop-by-hop headers stripped, overrides, history capped at 50 with one atomic `$push`. `POST /api/requests/:id/replay` requires the bin's manage token. UI: Replay tab with target (remembered per bin), header/body overrides, result card, history. Now 460 backend + 165 frontend tests.
- **M8.5:** hosted. UI on Vercel (https://hooksmith-black.vercel.app, Root Directory `frontend`, SPA fallback, security headers), API on Render (https://hooksmith-api.onrender.com, `render.yaml` blueprint), MongoDB on Atlas. `VITE_API_BASE_URL` (build time) prefixes API and stream URLs; `TRUST_PROXY` hop count (Render = 3, found from a live header); `PUBLIC_BASE_URL` falls back to `RENDER_EXTERNAL_URL`. Live checks passed: health with DB up, CORS from the Vercel origin, hook URL on Render, capture, SSE event cross-origin, replay to httpbin 200, replay to 127.0.0.1 / localhost / 169.254.169.254 → `BLOCKED_TARGET`. Guide: `docs/DEPLOY.md`. Now 471 backend + 169 frontend tests.

## In progress

- Nothing. Next Code0 task: Task 2 (`diffService.js`) at the start of M9.

## Next

- M9: diff, cURL, signatures (Code0 Task 2 first). Then M10, M10.5 (playground UI, share links, dark mode), M14 docs.

## Known limitations

- `docs/API.md` covers test-webhook, `PATCH /api/bins/:slug`, the stream, replay and the catcher's response pipeline; the M1/M2 endpoints still need entries.
- `safeFetch` has a DNS-rebinding gap (checked IP is not pinned for the connection); for Code0 Task 4.
- Replay was not clicked through in a browser by Claude (no DB access in the session); covered by integration tests.
- Only the newest 50 requests are shown (no "load more" yet). No cap yet on open live streams.
- No rate limiting yet on the catcher or the test-webhook endpoint (planned with cross-cutting hardening).
- Request listing returns full bodies (up to 1MB each); a lighter list view may be needed if the inbox feels slow.
- `npm run seed` has no script yet (M10). See LIMITATIONS.md for product limitations.
