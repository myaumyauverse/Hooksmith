# Bug Log

> Why this file exists: every non-trivial bug, how it was found and how it was fixed, with a regression test as proof.

Entry template:

```
### <short title>
- Symptom:
- Root cause:
- Fix:
- Regression test:
- Commit:
```

### Capture crashed with 500 when its bin was deleted mid-request

- Found by: Code0 Task 1 (pipeline explanation) flagged "bin expired between lookup and capture" as a failure point. Its reasoning was wrong (expiry alone is harmless, `findByIdAndUpdate` ignores `expiresAt`), but deletion in that window is a real crash.
- Symptom: if the TTL sweep or `DELETE /api/bins/:slug` removes a bin after `loadBin` found it, `TypeError: Cannot read properties of null (reading 'requestCount')` and the sender gets 500 instead of 404.
- Root cause: `nextSeq` (`backend/src/services/captureService.js`) assumed `findByIdAndUpdate` always returns a document; it returns `null` when no document matches.
- Fix: `nextSeq` throws `AppError(404, 'BIN_NOT_FOUND')` when the update matched nothing. Nothing is stored for the deleted bin.
- Regression test: `tests/integration/captureService.test.js` › `bin deleted between lookup and capture` › `rejects with 404 BIN_NOT_FOUND instead of crashing, and stores nothing` (failed with the TypeError before the fix).
- Commit: 3f9e44a

### Inbox kept polling a missing or deleted bin every 2s

- Found by: `/review` after M3.
- Symptom: opening `/b/<unknown-slug>` showed the not-found page, but `GET /api/bins/<slug>/requests` was still called every 2s, each returning 404, for as long as the tab stayed open. A bin deleted or expired mid-session behaved the same way.
- Root cause: `BinWorkspace` calls `useRequests(slug)` before its `notFound` early return, so the hook stays mounted and polls. `useRequests` treated a 404 like a temporary error and scheduled the next poll.
- Fix: `useRequests(slug, { enabled })`. The workspace passes `enabled: Boolean(bin)`. A 404 ends polling, and `poll()` returns early once stopped, so `refresh()` or a tab switch cannot restart it.
- Regression test: `frontend/src/hooks/useRequests.test.js` › `stops polling for good when the bin is gone (404)`, `does not poll until enabled`; `frontend/src/pages/BinWorkspace.test.jsx` › `shows not found for a missing bin and never polls it`.
- Commit: e368cab

### Inbox looked live while the server was down, and times froze

- Found by: `/review` after M3.
- Symptom: (1) when polling failed after requests had loaded, the list stayed on screen with no warning, so a dead connection looked like a quiet inbox. (2) "just now" never changed to "1m ago" until a new request arrived.
- Root cause: (1) `RequestList` only rendered `error` when the list was empty. (2) Idle polls return the same array (`mergeLatest`), so nothing re-rendered, and `formatRelativeTime` read `Date.now()` only during render.
- Fix: (1) an alert banner above a non-empty list ("Connection lost, retrying…", or "This bin no longer exists" on 404). (2) a `useNow(30s)` clock in `RequestList`, passed to each row; its interval is cleared on unmount.
- Regression test: `frontend/src/components/requests/RequestList.test.jsx` › `warns when polling fails while requests are already shown`, `says the bin is gone instead of retrying after a 404`, `keeps relative times current without new requests`.
- Commit: c5e3d57

### Copying the hook URL failed silently

- Found by: `/review` after M3.
- Symptom: on plain-HTTP self-hosting (no clipboard API) or with clipboard permission denied, clicking Copy did nothing and showed nothing.
- Root cause: `useClipboard().copy` returns `false` on failure, and `TopBar` ignored the result.
- Fix: `TopBar` shows an error toast asking the user to copy manually when `copy` returns `false`.
- Regression test: `frontend/src/components/layout/TopBar.test.jsx` › `tells the user when copying fails`.
- Commit: e70a27e

### Workspace re-read localStorage on every render

- Found by: `/review` after M3.
- Symptom: `JSON.parse` of the saved bins list ran on every render of `BinWorkspace`, including renders triggered by polling and by selecting requests.
- Root cause: `findLocalBin(slug)` was called directly in the render body.
- Fix: `useMemo(() => findLocalBin(slug)?.manageToken, [slug])`.
- Regression test: `frontend/src/pages/BinWorkspace.test.jsx` › `reads the manage token from storage once, not on every render`.
- Commit: 2a194fa

### "Could not load this bin" was a dead end

- Found by: manual browser test after v0.1.0 (reloading the page while the backend was stopped).
- Symptom: the workspace showed "Could not load this bin – Request failed with status 502" and stayed there after the backend came back; only a manual reload recovered.
- Root cause: `useBin` fetched the bin once per slug and had no retry path; the error page had no action.
- Fix: `useBin` retries every 5s after any non-404 error and exposes `retry()`; the error page says "Retrying automatically…" and has a Retry button. The error stays on screen during retries (no spinner flicker). A 404 is final and never retried; the timer is cleared on unmount.
- Regression test: `frontend/src/hooks/useBin.test.js` › `retrying after a server error` (5 tests); `frontend/src/pages/BinWorkspace.test.jsx` › `recovers from the error page with Retry once the server is back`.
- Commit: fa5863b

### Connection-lost banner showed a raw HTTP status

- Found by: manual browser test after v0.1.0.
- Symptom: the banner read "Connection lost, retrying… (Request failed with status 502)", which means nothing to a user.
- Root cause: the banner interpolated `error.message` from the API client.
- Fix: the banner text is just "Connection lost, retrying…"; the technical reason moved to the `title` attribute (visible on hover) for debugging.
- Regression test: `frontend/src/components/requests/RequestList.test.jsx` › `warns when polling fails while requests are already shown`.
- Commit: a44b4e0

### Every 2s poll printed ~60 lines of request log

- Found by: manual browser test after v0.1.0 (terminal flooded while the inbox was open).
- Symptom: each UI poll logged the full request and response, including every header, at info level: about 60 lines every 2 seconds, hiding real webhook traffic and startup errors.
- Root cause: `pino-http` was used with its defaults (full `req`/`res` serializers, everything at info).
- Fix: `lib/requestLog.js` logs one line, "GET /path 200 3ms", with only method, url and status (no headers, so no tokens either). Successful API reads go to debug (hidden at the default level); captured webhooks stay at info; 4xx is warn, 5xx is error. Dev pretty output hides the structured fields; production JSON keeps them.
- Regression test: `backend/tests/unit/requestLog.test.js` (one short line without headers, levels per case).
- Commit: 93a4555

### A busy port crashed the backend with a raw stack trace

- Found by: manual test after v0.1.0 (starting a second backend while one was already running).
- Symptom: `Error: listen EADDRINUSE ... Unhandled 'error' event` with a Node stack trace, which reads like a bug in Hooksmith.
- Root cause: `server.js` called `app.listen()` without handling the server's `error` event.
- Fix: `lib/listen.js` wraps `app.listen` in a promise; `EADDRINUSE` becomes one `PORT_IN_USE` error, and `server.js` logs it as a single line ("Port 5000 is already in use. Stop the other process using it … or set PORT in .env.") and exits 1.
- Regression test: `backend/tests/unit/listen.test.js` › `turns a busy port into one clear error instead of a crash`.
- Commit: 113972d

### Forget silently threw away a bin's only manage token

- Found by: manual browser test after M4. An alias was "already in use", but the bin was missing from "Your recent bins": it had been forgotten, and with it the only way to manage it.
- Symptom: one click on **Forget** removed the bin from the Landing list with no warning. The bin stayed live on the server, but this browser could no longer change its response or clear its requests, and its alias stayed taken until it expired. The label suggested a harmless or a deleting action; it was neither.
- Root cause: the local list is the only copy of each manage token (the server stores just its hash and shows the token once), but `Landing.jsx` called `removeBin` directly on click, without explaining what is lost.
- Fix: `confirmForget` asks first, saying the bin stays live and that it can no longer be changed from this browser; cancelling keeps the entry. The button's tooltip says it does not delete the bin. A real Delete stays planned for M13.
- Regression test: `frontend/src/pages/Landing.test.jsx` › `warns before forgetting and keeps the bin when cancelled` and `explains on hover that Forget does not delete the bin` (both failed before the fix), plus `forgets the bin once confirmed`.
- Commit: 8a7ef24

### A bin's response could run script on the app's own origin

- Found by: `/review` of M7. Templating made it reachable by anyone who can send a link, not just the bin owner.
- Symptom: a bin set to `text/html` is served from the same origin as the UI (always through the Vite proxy in dev, and in any single-origin deployment). It could also replace helmet's CSP with its own `Content-Security-Policy` custom header. Its page could then read `localStorage`, which holds the manage token of every bin the visitor created. With M7, a `text/html` bin that echoes `{{request.query.x}}` reflects whatever a crafted link puts there. Even under helmet's `script-src 'self'`, the page could load `<script src="/hook/other-bin">`, since a second bin is the same origin.
- Root cause: catcher responses are content chosen by users and senders, but they were served as ordinary documents of the app's origin, and the CSP header was not on the reserved list.
- Fix: `buildResponse` always sets `Content-Security-Policy: sandbox`, after custom headers, so every path that sends `response.headers` (normal, chaos and 503 answers) carries it. A sandboxed document gets an opaque origin, so it cannot reach the app's storage or cookies. The header is now reserved in `lib/headers.js` (PATCH refuses it, and a stored one is skipped) and in the UI's validation.
- Regression test: `backend/tests/integration/simulation.integration.test.js` › `sandboxes every response so a bin page cannot run on the app origin` (failed before the fix); `backend/tests/unit/responseService.test.js` › `buildResponse headers`.
- Commit: d75c0b2

### Hosted backend recorded Render's internal IP as every sender's address

- Found by: the M8.5 live check. A webhook sent with a forged `X-Forwarded-For: 6.6.6.6` was stored with IP `10.27.69.11` instead of the sender's public address.
- Symptom: every captured request on Render showed the same private `10.x` address. The planned M13 rate limits would have treated all senders as one client.
- Root cause: `TRUST_PROXY=true` mapped to Express `trust proxy = 1`, assuming one proxy. The live header was `6.6.6.6, <client>, <Cloudflare>, <Render LB>`, and the socket peer is a further internal hop, so the real client sits 3 trusted hops in.
- Fix: `TRUST_PROXY` is now a hop count (0–10; `true`/`false` still mean 1/0), and `render.yaml` sets 3. Never `true` in Express, which would take the leftmost entry the caller controls.
- Regression test: `backend/tests/unit/env.test.js` › `TRUST_PROXY (number of proxy hops in front of the app)`; `backend/tests/unit/trustProxy.test.js` (the captured Render chain: 3 hops → client, 1 hop → internal address).

### Bin workspace rendered a blank white page

- Found by: the owner, opening a new bin in the browser after M10.6 (`/b/<slug>` showed only a white page; the API never got `GET /api/bins/<slug>`).
- Symptom: every bin page crashed on first render. React unmounted the whole tree, because there was no error boundary.
- Root cause: the workspace keeps `filters` as `null` until a search is run. `ExportMenu` passes it to `exportUrl` → `toQueryParams({ filters: null })`. A default parameter (`filters = EMPTY_FILTERS`) only replaces `undefined`, so `null.q` threw. The page tests mocked `api/endpoints.js`, including `exportUrl`, so the real code never ran in a test.
- Fix: `toQueryParams` uses `filters ??= EMPTY_FILTERS`. The workspace test now uses the real `exportUrl`. A new `App.smoke.test.jsx` renders the real app tree with the real API module and only the network faked. An `ErrorBoundary` in `main.jsx` shows the error and a Reload button instead of a blank page.
- Regression test: `frontend/src/lib/requestFilters.test.js` › `treats null filters (no search yet) as no filters` (failed before the fix); `frontend/src/App.smoke.test.jsx` › `renders the workspace with the real API module`. With the old `requestFilters.js`, 21 workspace and smoke tests fail.
- Commit: 0846129

### Recent bins led to "Not found" pages

- Found by: the owner, clicking saved bins on the landing page (`hello`, `75e6561f`), which went to "Bin does not exist or has expired".
- Symptom: the recent-bins list showed bins the server no longer had (expired, or made while the backend used another database, e.g. Docker Mongo in v0.1.1 vs Atlas now), with no way to tell or clean up except one by one with a warning that no longer applied.
- Root cause: the list lives only in this browser's localStorage and was never checked against the server. Bin expiry itself works as designed (7 days from last activity by default).
- Fix: `useBinStatus` checks each saved bin (4 at a time; network errors count as unknown, so bins are never hidden when the server is just down). Missing bins are struck through with "expired, or not on this server", have no link, can be forgotten without the token warning, and can all be removed at once. A bin's 404 page offers "Remove from my recent bins" when the bin is in the list.
- Regression test: `frontend/src/pages/Landing.test.jsx` › `marks saved bins the server no longer has, and removes them on request`, `keeps bins as links when the server cannot be reached`; `frontend/src/pages/BinWorkspace.test.jsx` › `offers to remove a missing bin from the recent list`.
- Commit: b740d42

### M11/M12 review: four queue and catcher bugs

- Found by: the code review of M11/M12 on 2026-12-13, before the M13 hardening.
- Symptoms and root causes:
  1. **Late result overwrote a newer run.** `completeJob`/`failJob` updated by `_id` only. After a stale lock was recovered and the job claimed again, the first worker's late answer could overwrite the second run's state.
  2. **Retrying jobs whose request was gone.** A job whose captured request had been cleared or deleted retried `maxRetries` times (up to 8 backoffs) before `dead`, although no retry could succeed.
  3. **Jobs kept forever.** `done`/`dead` jobs had no expiry, so the collection only grew. Pending jobs of a deleted rule also still ran.
  4. **Rules silently skipped.** Rules did not run for test webhooks, although `testWebhookService` was written to "pick them up for free". They also did not run for hits answered `503` when no held-connection slot was free, although those requests are stored.
- Fix: finishing a job now requires `{status: 'running', lockedAt}` of the claim. A deleted request returns `terminal: true` and the job goes straight to `dead`. Finished jobs get `expiresAt` (+7 days, TTL index), cleared on retry. `DELETE …/rules/:ruleId` cancels the rule's pending jobs and returns `cancelledJobs`. One `ruleService.enqueueMatchingRules` (never throws) now serves the catcher, the 503 path and test webhooks.
- Regression test: `backend/tests/integration/m11Hardening.integration.test.js` (6 tests; the suite fails against the old code).
- Commit: 21ef14e

### Rule editor dropped action headers on save

- Found by: the M11 review.
- Symptom: a rule whose `respond` or `http_request` action had headers (from a template or the API) lost them when saved from the UI. Also: Re-run, toggle and delete failures did nothing visible, delete had no confirmation, and live job events ignored the Jobs tab's status filter.
- Root cause: the editor rebuilt each action by hand and never included `headers`, with no header fields at all. Row actions called async functions from `onClick` without handling the rejection.
- Fix: `lib/ruleForm.js` converts rule ↔ form state in both directions (headers as `Name: value` lines, malformed lines named), the editor gains header fields and an edit mode, and row actions report errors through a toast.
- Regression test: `frontend/src/lib/ruleForm.test.js` › `keeps every field, including action headers, through edit and save`; `RulesModal.test.jsx` › `edits an existing rule…`, `reports a failed re-run…`, `asks before deleting a rule`; `useRules.test.js` › `keeps the list consistent with an active status filter`.
- Commit: af368bc

### CLI printed a wrong hook URL

- Found by: the M12 review. `hooksmith listen` printed `Listening to <server>/h/<slug>`, but hook URLs are `/hook/<slug>`. The integration test asserted the wrong text, so it kept the bug in place.
- Fix: print `/hook/<slug>`, correct the README example and the test.
- Commit: 182cf8c

### A rate-limit 429 broke form error handling

- Found by: a new M13 component test (`ResponseRulesModal` › `shows a rate-limit error with the wait time…`) before the code shipped. It failed with `TypeError: object is not iterable` and no alert on screen.
- Symptom: after the new limiter refused a save, the Response modal showed no error and stayed stuck; the same would happen in the Signature settings form.
- Root cause: the 429 put `{ retryAfterSec }` in `error.details`, but everywhere else in the API `details` is a list of `{ path, message }` field errors, and the forms loop over it with `for…of`.
- Fix: the 429 no longer sends `details` (the `Retry-After` header already carries the wait), and `ApiError` keeps `details` only when it is an array, so no future error shape can break the forms.
- Regression test: `frontend/src/components/config/ResponseRulesModal.test.jsx` › `shows a rate-limit error with the wait time and keeps the form open`; `frontend/src/api/client.test.js` › `keeps details only when they are a list…`; `backend/tests/integration/hardening.integration.test.js` › `catcher: 429 + Retry-After…` (asserts the exact error body).
- Commit: `fix: keep api error details a list so a 429 cannot break form errors`

### `npm ci` failed on every fresh clone

- Found by: the M13 fresh-clone check (a clean `node:20` container), before CI existed.
- Symptom: `npm ci` stopped with `EUSAGE … Missing: @hooksmith/cli@0.1.1 from lock file`, so a new contributor, the planned GitHub Actions job and the Docker build could not install anything. Local machines never noticed because they already had `node_modules`.
- Root cause: M12 added the `cli` workspace to the root `package.json`, but `package-lock.json` was committed without its entry.
- Fix: regenerate the lock with `npm install`; CI now runs `npm ci`, so a lock out of step fails the build at once.
- Regression check: `npm ci --dry-run` succeeds; the CI workflow runs `npm ci` on every push.
- Commit: `fix(build): add the cli workspace to package-lock.json`

### Job TTL index check raced Mongoose background index creation

- Found by: running the test suite during M13 hardening (`m11Hardening.integration.test.js` failed intermittently).
- Symptom: `m11Hardening.integration.test.js` › `sets expiresAt on done and dead jobs…` occasionally failed asserting that the `expiresAt` TTL index existed on `Job.collection`.
- Root cause: `useTestDB()` clears collections between tests, and Mongoose creates schema indexes asynchronously in the background unless `await Job.init()` is awaited before inspecting `Job.collection.indexes()`.
- Fix: `await Job.init()` before `Job.collection.indexes()` in the test.
- Regression test: `backend/tests/integration/m11Hardening.integration.test.js` › `sets expiresAt on done and dead jobs, and clears it on retry`.
- Commit: `fix: address issues found in security review (see docs/BUGS.md)`

### M13 security review (reviewer agent)

- Found by: `.claude/agents/reviewer.md` security review of M13 hardening and M11 rule actions.
- Symptoms, root causes, fixes, and regression tests:
  1. **F1 — Unbounded hook limiter keys and no cross-bin IP cap:** `req.path` was used raw in the `/hook` limiter key, so flooding long random slugs grew memory and bypassed per-bin limits by rotating slugs. Fixed with `hookSlugKey()` (decodes, lowercases, maps non-slugs to one `'?'` bucket) and a per-IP total cap (`10×` `RATE_LIMIT_HOOK_PER_MIN`) in `backend/src/routes/index.js`. Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 1: hook limiter keys are bounded`.
  2. **F2 — Uncapped live SSE streams per IP and unbuffered replay backpressure:** one IP could hold unlimited SSE connections, and `streamService.openStream` replayed batches without waiting for socket `drain`. Fixed with `capConcurrent` (`MAX_STREAMS_PER_IP`, default `10`, returning `429 TOO_MANY_STREAMS`) and `sink.drain()` between replay batches in `streamService.js` / `streamController.js`. Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 2: live streams are capped per IP and respect backpressure`.
  3. **F3 — Bin-creation rate limit bypassed via trailing slash or casing:** `isBinCreate` checked exact `/bins`, missing `/api/bins/` and `/api/BINS`. Fixed by normalising `req.path.replace(/\/+$/, '').toLowerCase() === '/bins'`. Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 3: the bin-creation limit has no path-spelling bypass`.
  4. **F4 — Percent-encoded hook slugs got separate rate-limit windows:** `/hook/%61bc` was counted separately from `/hook/abc`. Fixed in `hookSlugKey()` by percent-decoding before lowercasing. Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 4: the hook limiter has no percent-encoding bypass`.
  5. **F5 — Rule actions could loop back into Hooksmith:** rules could target `PUBLIC_BASE_URL/hook/...` or bounce through an external domain/proxy back into Hooksmith. Fixed with `isOwnHookUrl()` in `ruleSchemas.js` and `HOP_HEADER` (`x-hooksmith-hops`, `MAX_RULE_HOPS = 3`) propagated by `actionRunner.js` and checked by `ruleService.enqueueMatchingRules` (unreadable/redacted hop headers count as the max). Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 5: rule actions cannot loop through Hooksmith`.
  6. **F6 — Request values in URL templates could alter the target hostname:** `encodeURIComponent` leaves `.` unencoded, so `https://api.x.com{{request.query.p}}` with `p=.evil.com/` resolved to `api.x.com.evil.com`, and stored rules lacked a runtime host guard. Fixed with `isFixedHostUrlTemplate()` in `backend/src/lib/urlTemplate.js` enforced in both `ruleSchemas.js` and `actionRunner.renderUrl` (returning `''` at runtime if invalid so `safeFetch` fails the job visibly). Proof: `backend/tests/unit/urlTemplate.test.js` and `backend/tests/integration/securityReview.integration.test.js` › `finding 6: values put into URL templates cannot change the host`.
- Commit: 6c477ff

### Code0 Task 4: DNS rebinding TOCTOU in safeFetch and unguarded releaseDeferredJob

- Found by: Code0 Task 4 security/concurrency review of `safeFetch.js`, `ssrfGuard.js`, and `queueService.js`.
- Symptoms and root causes:
  1. **DNS rebinding (SSRF-1 / SF-1):** `ssrfGuard.checkTarget()` resolved the hostname via `lookup()`, verified every returned IP was public, and returned only `{ ok: true, url }`. `safeFetch()` then called `globalThis.fetch()`, which resolved the hostname a second time—letting a DNS server that answers with a public IP first and `127.0.0.1` / `169.254.169.254` second bypass the guard.
  2. **Unguarded deferred job release (QS-6):** `queueService.releaseDeferredJob()` updated by `_id` alone (`Job.findByIdAndUpdate`), unlike `completeJob` and `failJob` which filter by `ownedBy(job)` (`{ _id, status: 'running', lockedAt }`).
- Fix: `checkTarget()` now returns the validated `addresses` list, and `safeFetch()` sends requests over Node's `node:http` / `node:https` with `agent: false` and a `makePinnedLookup(addresses)` `lookup` callback (keeping `BAD_PORTS` and `fetchImpl` test-injection intact, with zero new dependencies). `releaseDeferredJob(job, nextRunAt)` now filters by `ownedBy(job)`.
- Regression tests: `backend/tests/unit/safeFetch.test.js` › `pins the validated DNS addresses so a second lookup cannot rebind to localhost` (failed before the fix by reaching the local server `200`), `makePinnedLookup` unit tests; `backend/tests/unit/ssrfGuard.test.js` › `allows a hostname that resolves only to public addresses and returns them for pinning`; `backend/tests/unit/queueService.test.js` › `releaseDeferredJob ignores jobs whose lock was taken by another worker`.
- Commit: `fix(backend): pin validated DNS addresses in safeFetch and guard deferred job release`

### Inspector tabs hidden on phones

- Found by: external review of the README mobile screenshot (390px wide).
- Symptom: the request inspector has seven tabs (Overview, Headers, Body, Query, cURL, Signature, Replay). At 390px only the first four and a half fit; the rest sat in a sideways scroller with no visible cue, so cURL, Signature and Replay looked missing.
- Root cause: the shared `Tabs` underline variant is `overflow-x-auto` with `shrink-0` tabs, which suits short tab rows but hides overflow on a long one.
- Fix: the inspector passes `className="flex-wrap"`, so its tabs wrap onto a second row when they run out of room. Desktop is unchanged (they fit on one row).
- Regression test: `frontend/src/components/requests/RequestInspector.test.jsx` › `wraps its section tabs instead of hiding them in a sideways scroller on phones` (failed before the fix); checked visually at 390px in the re-recorded `docs/screenshots/app/dark-workspace-mobile.png`.
- Commit: `fix(frontend): wrap inspector tabs on narrow screens`
