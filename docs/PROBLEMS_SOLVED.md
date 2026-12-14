# Problems Solved

> Why this file exists: records the hard engineering problems, the options considered and the evidence that the chosen fix works (PROJECT_SPEC.md §15). An entry without proof does not count.

Entry template:

```
### <problem>
- Why it's hard:
- Options considered:
- Decision and why:
- Proof (test name or reproducible command):
- Commit:
```

### Per-bin request expiry without rebuilding a TTL index

- Why it's hard: the spec asked for a fixed 7-day TTL index on `CapturedRequest.receivedAt` that skips pinned requests, but M10 lets each bin choose its own expiry (`1h`…`never`). A TTL index has one fixed `expireAfterSeconds` for the whole collection, so per-bin expiry would need the index dropped and rebuilt, and pinned requests would need a partial filter.
- Options considered: (1) fixed TTL on `receivedAt` with `partialFilterExpression: {pinned: false}`, rebuilt in M10; (2) no TTL, only the `cleanupService` sweep; (3) a per-document `expiresAt` with `expireAfterSeconds: 0`.
- Decision and why: (3). Each document carries its own deadline; `null` (pinned or `never`) is ignored by the TTL monitor, so no partial filter is needed and M10 only changes how the date is computed. Same pattern on `Bin.expiresAt`.
- Proof: models load against a real mongod with `{expiresAt: 1}` TTL indexes on both collections (`listIndexes`); expiry behaviour itself is tested in M10.
- Commit: 2cd312b

### `"false"` in `.env` turning a security flag on

- Why it's hard: env vars are always strings, and `z.coerce.boolean()` uses JavaScript truthiness, so `ALLOW_PRIVATE_TARGETS=false` parses as `true`. That silently disables the SSRF guard: the opposite of what was written.
- Options considered: `z.coerce.boolean()` (wrong for `"false"`); `z.stringbool()` (also accepts `yes`/`on`/`1`, more surface than needed); an explicit `enum(['true','false'])` transform.
- Decision and why: the explicit enum. Only the two literal words are accepted, anything else fails at boot with the key named. The production default (`false`) is applied after parsing because it depends on `NODE_ENV`.
- Proof: `tests/unit/env.test.js` › `ALLOW_PRIVATE_TARGETS` › `parses "false" as false`. Mutation check: swapping back to `z.coerce.boolean()` fails 2 tests.
- Commit: bcb8f6d (implementation), 28fe830 (tests)

### Capturing any body without crashing

- Why it's hard: webhook senders send malformed JSON, binary, empty bodies and odd keys. `express.json()` rejects bad JSON with a 400 before our code runs, which loses the very requests a developer is trying to debug. Even valid JSON can be refused by MongoDB (keys like `$where` or `a.b`), and a `__proto__` key can pollute prototypes if copied naively.
- Options considered: (1) per-type parsers (`express.json`, `urlencoded`, `text`) with an error handler that tries to recover the body (the bytes are already consumed by then); (2) `express.raw()` for every content type, then tolerant parsing in our own code.
- Decision and why: (2). The raw `Buffer` is always kept (UTF-8 text, or base64 when it is not valid UTF-8 or has NUL bytes); `parseBody` adds a best-effort `parsedBody` and returns `null` instead of throwing. Forms are built with `Object.fromEntries`, so `__proto__` becomes plain data. If MongoDB still rejects the parsed view, `captureService` saves again without `parsedBody`/`query`; `rawBody` and `fullUrl` still hold everything. The bin is looked up _before_ the body is read, so unknown slugs get a 404 without buffering up to 1MB.
- Proof: `tests/unit/parseBody.test.js` (malformed JSON, binary, NUL bytes, `__proto__`, empty inputs); `tests/integration/captureService.test.js` › `still captures JSON whose keys MongoDB may dislike`.
- Commit: 6ae408a (parser), 957389a (ingestion)

### Unique, ordered request numbers under concurrent webhooks

- Why it's hard: senders retry and fan out, so many hits for one bin arrive at the same moment. Reading `requestCount`, adding 1 and writing it back lets two requests read the same value and get the same `seq`. `seq` is later used for paging, SSE resume ids and fail-first-N chaos, so duplicates break all three.
- Options considered: (1) read-then-write in application code; (2) a separate counters collection; (3) one atomic `findByIdAndUpdate` with `$inc` that returns the new value.
- Decision and why: (3). MongoDB applies `$inc` atomically on a single document, and `returnDocument: 'after'` hands back the value this request produced. A unique `{binSlug, seq}` index makes a duplicate impossible to store even if the logic were wrong.
- Proof: `tests/integration/captureService.test.js` › `never assigns the same seq to concurrent requests` (25 parallel captures → seq 1..25). Mutation check: swapping in read-then-write fails 2 tests.
- Commit: 957389a

### Paging a list that grows while you read it

- Why it's hard: the inbox is newest first and webhooks keep arriving. With `skip/limit`, each new request shifts every offset by one, so the next page repeats an item; `skip` also gets slower the deeper you page. `receivedAt` is not a safe cursor on its own because two requests can share a millisecond.
- Options considered: (1) `skip/limit`; (2) `receivedAt` + `_id` compound cursor; (3) the per-bin `seq` as cursor.
- Decision and why: (3). `seq` is unique per bin, strictly increasing and already indexed (`{binSlug, seq}`), so a page is "`seq < cursor`, sorted by `seq` descending, limit n+1". The extra item tells whether another page exists without a count query. Clearing the inbox keeps `requestCount`, so `seq` never repeats.
- Proof: `tests/integration/requests.integration.test.js` › `pages with the cursor without gaps or duplicates` (a new webhook arrives mid-paging). Mutation check: changing `$lt` to `$lte` fails it.
- Commit: 1813bb7

### A "send test webhook" button without an outbound HTTP call

- Why it's hard: the obvious version has the server `fetch` its own public hook URL. That is an outbound request whose target comes from config (`PUBLIC_BASE_URL`), and the project rule is that every outbound call goes through `safeFetch` (SSRF guard, timeouts), which does not exist until M8. Behind a proxy or in Docker the server may also be unable to reach its own public URL.
- Options considered: (1) `fetch(PUBLIC_BASE_URL/hook/:slug)` now, move it to `safeFetch` in M8; (2) build `safeFetch` early; (3) hand the sample straight to `captureService.captureRequest`, the function the catcher itself calls.
- Decision and why: (3). The sample goes through the same capture path as a real hit (seq, parsing, pruning, and later SSE and rules), with no network and no SSRF surface. The request schema accepts only a preset name, never a URL. The trade-off: the catcher's HTTP layer (body limit, configured response) is not exercised, which is fine because the button exists to put realistic data in the inbox. Presets are signed with a fixed demo secret so the M9 signature feature can verify them.
- Proof: `tests/integration/testWebhook.integration.test.js` (each preset is stored and listed; an unknown preset or an extra `url` field gives 400 and stores nothing); `tests/unit/samplePayloads.test.js` (each provider's signature scheme).
- Commit: 80831ea

### Polling that never overlaps, idles cheaply and cleans up

- Why it's hard: `setInterval(fetch, 2000)` fires again even when the last request has not returned, so a slow server gets more and more parallel requests and responses can arrive out of order. Polling a background tab wastes requests, and a timer left running after the page unmounts keeps fetching and calls `setState` on an unmounted component.
- Options considered: (1) `setInterval`; (2) a `setTimeout` chain that schedules the next poll only after the current one settles; (3) SSE right away (planned for M6).
- Decision and why: (2) until M6. One request is in flight at most. Polling stops on `visibilitychange` to hidden and runs immediately when the tab comes back. The effect cleanup clears the timer and aborts the in-flight fetch. Idle polls return the previous array (`mergeLatest`), so React does not re-render the list every 2s.
- Proof: `frontend/src/hooks/useRequests.test.js` (no second call before `POLL_MS`, keeps polling after an error, zero timers left after unmount, pauses while hidden).
- Commit: 49ba751

### A Vitest hook that silently called a mock after every test

- Why it's hard: new `useBin` tests failed with `Error: nope` and `Cannot destructure property 'signal' of undefined`. Both errors pointed inside the tests, and `useBin` never calls `getBin` without options. The same test passed when copied into a scratch file.
- Options considered: suspected `mockRejectedValue` creating an eagerly rejected promise (switching to a lazy rejection did not help); then traced every `getBin` call by writing its arguments and stack to a file.
- Decision and why: the trace showed an extra call with no arguments. `beforeEach(() => getBin.mockReset())` returns the mock (`mockReset()` returns `this`), and Vitest runs a function returned from `beforeEach` as a teardown, so it called `getBin()` after each test. The fix is a block body, `beforeEach(() => { getBin.mockReset(); })`, with a comment. A grep found no other expression-bodied `beforeEach` in the frontend.
- Proof: `frontend/src/hooks/useBin.test.js` passes; all 3 tests failed with the expression body.
- Commit: 239b4af

### Partial config updates that keep every other setting

- Why it's hard: `PATCH /api/bins/:slug` takes only the fields that change. The direct version, `$set: { response: req.body.response }`, replaces the whole `response` subdocument, so changing the status quietly resets the body, content type, and the CORS, delay and jitter settings that M5 adds. The same field also needs a guard of its own: `contentType` goes into a response header on every catcher reply, so a stored CR/LF would inject headers into every webhook response.
- Options considered: (1) load the bin, merge in JS, `save()` (two round trips, and a race between concurrent edits overwrites one of them); (2) replace the whole subdocument and require clients to send every field (fragile, and breaks as M5 adds fields); (3) flatten the patch into dotted paths (`response.status`) for one atomic `$set` with `runValidators`.
- Decision and why: (3). One atomic update, only the sent keys change, and it keeps working as later milestones add fields. The zod schema rejects unknown keys and empty updates, and limits `contentType` to `type/subtype` with optional `; key=value` params. `responseService.buildResponse` also falls back to a safe default for anything invalid already stored, so the catcher never throws while building its reply.
- Proof: `backend/tests/integration/bins.integration.test.js` ("changes only the fields sent": name, body, content type and `cors` survive a status-only PATCH); `backend/tests/unit/binSchemas.test.js` and `responseService.test.js` (CR/LF content types rejected and ignored).
- Commit: 2fc80de

### "Fail the first N" on a bin that already has history

- Why it's hard: the spec counts chaos hits with `requestCount`, the bin's lifetime counter. Turning on "fail the first 2" for a bin that already has 13 requests then fails nothing, because hits 1 and 2 happened long ago. The 2-minute demo (503, 503, 200) breaks on any bin that was used before. The count also has to stay exact when many hits arrive at once.
- Options considered: (1) keep `requestCount` and document "first N of the bin's life" (useless for retry testing); (2) store `baseSeq = requestCount` on save and compute `seq − baseSeq`, which needs a pipeline update to read `requestCount` atomically, and pipeline updates skip Mongoose validators and evaluate `$`-strings in user values as field paths; (3) a separate `chaos.hits` counter, set to 0 in the same `$set` that saves any chaos field and `$inc`'d with `requestCount` in the hit's existing `findByIdAndUpdate`.
- Decision and why: (3). One atomic `$inc` returns both numbers, so concurrent hits each get a different chaos hit number and no extra query is needed. The reset is a plain `$set`, so validators still run and no user value is interpreted. Test webhooks and CORS preflights do not increment it, so they cannot use up a failure meant for the real sender. Clients cannot set `chaos.hits` (the schema rejects it).
- Proof: `backend/tests/integration/simulation.integration.test.js` › `fails the first N hits after saving, even on a bin with history` (503, 503, 200 after 14 earlier hits), `restarts the count every time chaos settings are saved`, `does not let test webhooks or preflights use up a fail-first slot`, and `fails exactly N of 20 simultaneous hits`.
- Commit: e855c3c

### Releasing a held-connection slot exactly once, even when the caller hangs up

- Why it's hard: a delayed response takes one of a limited number of slots, and every way out (normal answer, chaos drop, DB error, caller hang-up) must give it back exactly once, or the bin slowly locks up (leak) or the cap stops working (double release). Detecting the hang-up is a trap: the spec says `req.on('close')`, but since Node 16 `req` emits `close` as soon as the request body has been read, not when the client disconnects. And a listener attached after the DB write misses a hang-up that happens during it.
- Options considered: (1) release in each branch by hand; (2) a timer per slot as a safety net; (3) `acquire` returns an idempotent `release`, called in one `finally`; the hang-up is watched with `res.on('close')` from before the first `await`, and turned into an `AbortSignal` that cancels the cancellable `sleep` (clearing its timer).
- Decision and why: (3). One `finally` covers every exit, a second `release` call is a no-op, and an already-aborted signal makes `sleep` return at once, so a caller that left during the DB write is not held for the full delay. Requests over the cap are still captured (the sender did deliver them) and get `503` with `Retry-After`.
- Proof: `backend/tests/unit/heldConnections.test.js` (caps, double release), `backend/tests/unit/delay.test.js` (abort clears the timer), `simulation.integration.test.js` › `frees the slot as soon as the caller hangs up mid-delay` (slot free within 500 ms of a 5 s delay) and `sheds the request over the per-bin cap` (count back to 0 afterwards).
- Commit: 5115ff0

### Telling a CORS preflight from a plain OPTIONS request

- Why it's hard: with CORS on, browsers send an `OPTIONS` preflight before the real request, and it must get the CORS answer at once, or the real request is never sent. But `OPTIONS` is also a method people test with (`curl -X OPTIONS`), and M2 promises it is captured and answered like any other method. Chaos or a delay on a preflight would also make the browser fail before the request under test is even sent.
- Options considered: (1) answer every `OPTIONS` as a preflight (breaks plain `OPTIONS` captures); (2) let preflights through to the normal pipeline (chaos and delays break browser senders); (3) treat only `OPTIONS` with both `Origin` and `Access-Control-Request-Method` as a preflight, as the Fetch standard defines it.
- Decision and why: (3). Preflights get `204` with allowed methods, `Max-Age`, and the requested headers echoed only when they are a well-formed list of header names. They are still captured, but skip chaos and delay and do not count toward "fail the first N". With `cors` off, a preflight is just another request.
- Proof: `backend/tests/unit/responseService.test.js` › `preflight`; `simulation.integration.test.js` › `CORS preflight` (204 and captured, normal response when cors is off, plain OPTIONS gets the configured status).
- Commit: 29b1505

### Resuming a live stream without losing or repeating requests

- Why it's hard: a client that reconnects sends `Last-Event-ID` (the last seq it saw) and must get exactly what it missed. There are three ways to lose a request. (a) Replaying from MongoDB and _then_ subscribing to live events misses a request captured between the query and the subscribe. (b) The first page is loaded over REST before the stream opens, and a request can land in that gap too. (c) seq is taken (atomic `$inc`) _before_ the record is saved, so two simultaneous hits can be saved and streamed as 6 then 5. A client that saw 6 and dropped asks for "after 6" and never gets 5.
- Options considered: for (a), subscribe after the replay (loses events) vs subscribe first and hold live events back until the replay is done. For (c): (1) document it; (2) take the seq and save in one step (would need a transaction or a different counter design, and the catcher stores before a delay on purpose); (3) replay from a few seqs _before_ `Last-Event-ID` and let clients drop ids they already have.
- Decision and why: the stream subscribes first. Live events that arrive during the replay are held back and sent afterwards, skipping any seq the replay already sent. The first connect passes `?lastEventId=<newest seq loaded>`, because `EventSource` cannot set headers; later reconnects use the header the browser sends. The replay starts `REPLAY_OVERLAP` (10) seqs early, and the UI merges by id in seq order. That is cheap (a handful of duplicate events per reconnect) and needs no change to the capture path. The M12 CLI must dedupe by id the same way.
- Proof: `backend/tests/integration/stream.integration.test.js` › `finds a request that was saved out of seq order (the overlap window)` (fails with `REPLAY_OVERLAP = 0`, checked by hand), `replays requests after the id, starting a few seqs earlier, oldest first`, `holds live events during the replay, then sends them once without duplicates`, `replays more than one batch`; `frontend/src/hooks/useRequests.test.js` › `addRequest` (duplicates ignored, out-of-order placed by seq).
- Commit: 52c2116

### Falling back to polling only when live updates really cannot work

- Why it's hard: the fallback has to cover a proxy that blocks or buffers event streams, and a bin that is deleted while it is open. But `EventSource` fires the same `error` event when the dev server restarts (`node --watch` restarts on every save). Falling back on any error would leave the inbox on 2s polling for good after one backend edit. Never falling back would leave a blocked stream "connecting" forever.
- Options considered: (1) poll on the first error; (2) poll after N errors in a row; (3) poll after N errors only if the stream has _never_ opened, or at once if the browser closed it for good (`readyState === CLOSED`, which it does for a non-stream response such as a 404); otherwise let the browser keep reconnecting and show a banner.
- Decision and why: (3). A stream that was open and dropped is a server restart or a network blip. The browser reconnects every 3s (the server's `retry:` hint) and resumes from `Last-Event-ID`. A stream that never opens is a proxy or network that cannot carry it, so polling is the right answer. A closed stream goes to polling, whose existing 404 handling then stops updates with a clear message. The list shows a quiet "Updates every few seconds" note only while polling; live needs no label.
- Proof: `frontend/src/hooks/useRequests.test.js` › `a dropped live stream shows a banner and stays on the stream while the browser reconnects`, `falls back to polling when the stream never opens after 3 errors`, `falls back to polling when the browser closes the stream (bin gone), and polling stops on 404`.
- Commit: 28494d1

### Response templating that can read the request but never run code

- Why it's hard: a template is written by whoever holds the manage token and filled from a body written by any sender, so both sides are untrusted. Template engines that compile to JavaScript (`eval`, `new Function`) give a template full code execution. Even a plain property walk is dangerous in JavaScript: `{{constructor.constructor}}` reaches the `Function` constructor, and `__proto__` reaches `Object.prototype`. The catcher also must not fail or stall on a bad template, and a 100KB template repeating `{{request.body}}` over a 1MB body would otherwise build gigabytes of output.
- Options considered: (1) an existing engine (Handlebars, Mustache): a new dependency, and much more syntax than a response body needs; (2) regex replace over the template; (3) a small scanner with `indexOf`, fixed helper names, and paths read one own property at a time.
- Decision and why: (3). Each path segment must pass `Object.hasOwn` and must not be `__proto__`, `constructor` or `prototype`, so inherited properties are never reachable. JSON bodies are already safe to walk, since `JSON.parse` stores `__proto__` as plain data. The context holds only the request's method, path, headers, query and body plus `hit`. Rendering stops once the 100KB cap is reached, and the catcher wraps it in a try that falls back to the raw template. The file has no imports, so the UI preview imports the same file and always matches what senders get.
- Proof: `backend/tests/unit/templating.test.js` › `render safety` (constructor chains, `__proto__`, inherited methods, a JSON `__proto__` key leaving `Object.prototype` untouched, the output cap with 10,000 large tags); `backend/tests/integration/templating.integration.test.js` › `still answers and captures for hostile or broken templates`.
- Commit: 3a4cb06

### Replay without turning the server into an SSRF proxy

- Why it's hard: replay sends HTTP from the server to a URL the user typed. Blocking hostnames like `localhost` by name is not enough. `127.0.0.1` can be written as `2130706433`, `0x7f.1`, `0177.0.0.1`, `[::1]` or `[::ffff:127.0.0.1]`. Any hostname can have a DNS record pointing at `10.0.0.5` or `169.254.169.254` (cloud metadata, which holds credentials). A public URL can also answer `302 Location: http://169.254.169.254/`, and `fetch` follows redirects by itself. At the same time, replaying to `localhost:3000` is the main use case in development.
- Options considered: (1) a deny-list of host names or regexes over the URL text (misses the other spellings and DNS); (2) resolve once and check, letting `fetch` follow redirects (misses redirect hops); (3) parse with the WHATWG `URL` parser (which normalises the numeric spellings), resolve with `dns.lookup({ all: true })`, refuse if _any_ address is private, follow redirects by hand with `redirect: 'manual'`, and check every hop the same way; (4) also pin the checked IP for the connection (custom undici dispatcher) to stop DNS rebinding.
- Decision and why: (3), with no new dependency. IPv4 ranges are checked as integer CIDRs. IPv6 is expanded to 8 groups, and the IPv4-mapped, IPv4-compatible and NAT64 forms are judged by the IPv4 address they carry. `ALLOW_PRIVATE_TARGETS` (true unless `NODE_ENV=production`) skips the address checks but keeps the scheme and credential checks. All outbound HTTP goes through one `safeFetch`, so rule actions (M11) and monitors (M16) get the same protection. The replay route also requires the bin's manage token. (4) is left for the security review in Code0 Task 4 and listed in LIMITATIONS.md.
- Proof: `backend/tests/unit/ssrfGuard.test.js` (every range, decimal/hex/octal literals blocked without a DNS call, mixed public+private records refused); `backend/tests/unit/safeFetch.test.js` › `checks every redirect hop against the guard` (public host redirecting to the metadata IP: one fetch, then `BLOCKED_TARGET`), `drops credentials on a cross-origin redirect`; `backend/tests/integration/replay.integration.test.js` › `requires the manage token`, `rejects another bin's token`.
- Commit: 2a03485, bd2b351, a821af7

### Bounding a replay in time and memory when the target misbehaves

- Why it's hard: the target is often the developer's own half-written app. It can hang before answering, send headers and then stall the body, or stream forever. `await res.text()` buffers the whole body, and a per-call timeout around `fetch()` alone stops covering once headers arrive. The playbook's "dead port" check, `http://127.0.0.1:1`, also turned out to be a trap. Port 1 is on the fetch spec's bad-ports list, so Node refuses it with a bare `fetch failed` / `bad port` before connecting, which looked like an unknown failure.
- Options considered: (1) `AbortSignal.timeout()` per hop plus `res.text()` and slicing; (2) one `AbortController` for the whole exchange (guard, every redirect hop, headers and body) and a stream reader that stops after `maxBytes` and cancels the stream.
- Decision and why: (2). The timer is cleared in `finally`. Reading stops once more than 2 KB has arrived; the reader is then cancelled, which closes the connection. Errors are mapped from undici's `cause.code` to stable codes (`ECONNREFUSED`, `TIMEOUT`, …), and a refused port becomes `BLOCKED_PORT`. `safeFetch` and `replayRequest` never throw, so the route always answers.
- Proof: `backend/tests/unit/safeFetch.test.js` › `times out a slow target`, `stops reading an endless body` (a server writing forever: 100 bytes back, `truncated: true`), `returns ECONNREFUSED for a dead port` (a port taken from the OS and closed), `returns BLOCKED_PORT for a port fetch refuses`; `backend/tests/unit/replayService.test.js` › `aborts a slow target with TIMEOUT and closes the connection`.
- Commit: bd2b351, f33c9d3

### Hosting a long-running, stateful backend on free tiers

- Why it's hard: the obvious one-click choice, putting everything on Vercel, runs Express as serverless functions. Each instance has its own memory and is stopped after a time limit, so the in-memory `eventHub` would miss events captured by another instance, SSE streams would be cut off, and the held-connection caps would be counted separately in each instance. Splitting the hosts adds its own problems: a cross-origin API, the hook URL shown in the UI must name the backend and not the page's origin, `req.ip` becomes the proxy's address, and the Vercel CLI uploads the local `.env` unless told not to.
- Options considered: (1) everything on Vercel; (2) the static build on Vercel with `/api` rewritten to the backend (same origin, but proxied streams get cut off); (3) the static build on Vercel calling the Render backend directly, with the API origin baked in at build time; (4) Express serving the built UI on Render (one host, but slower page loads after a cold start and no CDN).
- Decision and why: (3). `VITE_API_BASE_URL` is put in front of every API path and the EventSource URL by one helper; when it is empty, dev keeps using the Vite proxy unchanged. On the backend, `TRUST_PROXY` (default 0, so a local caller cannot fake its IP) is a hop count; the live deploy showed Render needs 3 (see BUGS.md), and `PUBLIC_BASE_URL` falls back to Render's `RENDER_EXTERNAL_URL`, leaving only two secrets to type in. The `prepare: husky` script failed on production installs without dev dependencies, so it became `husky || true`. A `.vercelignore` keeps `.env` out of uploads. The first deploy failed: linked from `frontend/`, only that folder was uploaded, and the build could not find `backend/src/lib/templating.js`, which the UI shares for its preview. The project's Root Directory is now `frontend` while deploys upload the whole repo.
- Proof: `frontend/src/api/baseUrl.test.js` (relative without a base, trailing slashes dropped, stream URL prefixed); `backend/tests/unit/env.test.js` › `TRUST_PROXY`, `PUBLIC_BASE_URL`; `backend/tests/integration/health.test.js` › `trust proxy`; `backend/tests/unit/trustProxy.test.js` (the live Render header chain); a production `npm ci` and `vite build` with the variable set (URL found in the bundle).
- Commit: 7b8a1ee, cbeb704, a926a7f, 47396b3

### Signature checks that do not leak through timing and match what providers really send

- Why it's hard: comparing a computed HMAC with the received one using `===` returns at the first differing character, so the time taken tells an attacker how many leading characters of a forged signature are right. `crypto.timingSafeEqual` fixes that but throws when the lengths differ, which a sender controls. Hex decoding is also lenient: `Buffer.from('zz', 'hex')` silently gives an empty buffer instead of failing. Stripe signs `"<t>.<body>"`, may send several `v1` values while a secret is rotated, and needs a clock check. All of it runs inside the catcher, which must never fail. Finally, the stored `rawBody` is text, so bytes that are not valid UTF-8 would not round-trip into the HMAC.
- Options considered: (1) compare hex strings with `===`; (2) `timingSafeEqual` on the hex strings; (3) decode the received signature strictly (regex-checked hex/base64) to bytes and compare bytes with `timingSafeEqual` behind a length check, on the exact received body.
- Decision and why: (3). A wrong length is simply "not equal" without calling `timingSafeEqual`. A malformed header is its own reason (`malformed_header`), not a crash. For Stripe every `v1` candidate is compared (no early exit), and the timestamp is checked after the signature so a correct but old signature reports `stale_timestamp`. The check on arrival uses the request's raw `Buffer`. `verify()` is pure and wrapped in a try, so the catcher's answer never depends on it. `auto` recognises Stripe, GitHub and Razorpay headers, so the three test webhooks verify with the demo secret.
- Proof: `backend/tests/unit/signatureService.test.js` › `treats a truncated signature as a mismatch without throwing (length guard)`, `reports a stale timestamp only when the signature itself is right`, `accepts when any of several v1 signatures matches`, `checks exact bytes: a Buffer body with invalid UTF-8 verifies`, `never throws on odd input`; `backend/tests/integration/signature.integration.test.js` › `marks a forged webhook invalid, and the catcher still answers normally`, `verifies a body that is not valid UTF-8 using the bytes received`.
- Commit: 9a4bec7

### "Copy as cURL" that is safe to paste, proven by a real shell

- Why it's hard: the command is pasted into a terminal, and the URL, header values and body all come from whoever sent the webhook. A body containing `$(rm -rf ~)`, a backtick or a `'` must not break out of its quotes. Double quotes still expand `$`, backticks and `!`. Binary bodies cannot be put on a command line at all. Proxy headers (`x-forwarded-for`, Render's `rndr-id`) and `content-length` would make the copy wrong.
- Options considered: (1) double quotes with escaping (`\"`, `\$`, `` \` ``, `\!`): many rules, easy to miss one; (2) ANSI-C `$'...'` quoting: not POSIX `sh`; (3) single quotes for every value, with `'` written as `'\''`: one rule, nothing expands inside.
- Decision and why: (3), plus `--data-binary` (keeps newlines and a leading `@` literal), and binary bodies piped in with `printf '%s' '<base64>' | base64 -d | curl ... --data-binary @-`. Tests do not just compare strings. They run the command in `/bin/sh` with a fake `curl` that prints each argument it received, and check that every argument equals the original value.
- Also found: request ids are ObjectIds (timestamp, a per-process random value, then a counter), so neighbours of your own request id are guessable. A read-only `/api/requests/:id/curl` with no other check would let anyone read other bins' requests, headers included. Read-only routes by id therefore also take `?bin=<slug>` (the same read secret as the request list) and return 404 when it does not match.
- Proof: `backend/tests/unit/curlBuilder.test.js` › `quoting torture (run through /bin/sh)` (quotes, `$()`, backticks, backslashes, `!`, globs, newlines, unicode, binary bytes via base64); `backend/tests/integration/curl.integration.test.js` › `refuses a request id from another bin with 404`; `backend/tests/integration/curlRoundTrip.integration.test.js` (the real `curl` re-sends a signed GitHub webhook; the copy's body is identical and its signature still verifies).
- Commit: 0ca31d8, 320e0c4

### Sharing edit rights without accounts, and without leaking the token into logs

- Why it's hard: there are no accounts. The manage token is the only proof of ownership, and until now it lived only in the creating browser's localStorage. A share link needs to carry it, but a token in a path or query string ends up in server and proxy access logs, in Referer headers and in analytics. A wrong or truncated token must not be saved, or the browser looks like an owner and then fails on every action. React StrictMode runs effects twice in development, so an effect that strips the token from the URL can lose it before the check finishes.
- Options considered: (1) `/b/<slug>?token=...` (sent to the server, logged); (2) a server-side invite code that maps to the token (adds a collection and expiry rules); (3) the token in the URL fragment, `/b/<slug>#manage=<token>`, which browsers never send to any server, checked against a new endpoint that only answers 204 or an error.
- Decision and why: (3). `GET /api/bins/:slug/manage` reuses `requireManageToken` (constant-time hash compare) and returns 204 with `Cache-Control: no-store` and no body. The UI parses the fragment strictly (exactly one key, 64 lowercase hex characters), reads it once in a `useState` initializer so a second effect run still has it, strips any `#manage=` fragment with a `replace` navigation (`history.replaceState` underneath) whether the token is valid or not, and saves the token only after a 204. Other fragments are left alone. The share modal says plainly that the edit link gives full control and cannot be revoked yet.
- Proof: `backend/tests/integration/manageCheck.integration.test.js` (204, wrong token 403 without echoing it, another bin's token 403, missing 401, unknown 404); `frontend/src/hooks/useShareImport.test.jsx` › `refuses a wrong token and does not import it, but still strips the fragment`, `ignores a malformed fragment without calling the server and strips it`; `frontend/src/pages/BinWorkspace.test.jsx` › `imports a valid edit link`, `refuses a wrong edit link and saves nothing`.
- Commit: 48480c6, 2d49b65

### Dark mode for a whole UI without touching every component

- Why it's hard: the UI already had about 40 components written with light Tailwind classes (`bg-white`, `text-slate-700`, `bg-red-50` banners). Adding `dark:` variants to each one is a lot of churn, and any component that misses one shows a white box in dark mode. The page must also not flash light before React loads.
- Options considered: (1) `dark:` variants on every element; (2) new semantic utility names (`bg-surface`, `text-muted`) and a rewrite of every component; (3) keep the classes and, under `html.dark`, redefine the Tailwind v4 colour variables they read: invert the slate scale and `white`, swap each tint with its dark counterpart (50 ↔ 950, 700 → 300).
- Decision and why: (3). Tailwind v4 utilities read `var(--color-*)`, so one unlayered `html.dark { ... }` block in `index.css` re-themes every component, old and new. Two exceptions needed their own tokens: text on the indigo accent (`text-on-accent`, always white) and code blocks (`bg-code` / `text-code-fg`), which are dark in both themes. Modal backdrops moved to `bg-black/50`. The palette values are copied from Tailwind's own `theme.css`. A small inline script in `index.html` applies the saved or system theme before first paint, using the same rule as `lib/theme.js`.
- Proof: `frontend/src/components/common/ThemeToggle.test.jsx` (system default, toggle remembered across mounts, follows system changes until a choice is saved); `frontend/src/lib/theme.test.js`; `vite build` output contains the `html.dark` variable block and `.bg-white{background-color:var(--color-white)}`.
- Commit: dad0389

### A JSON tree that cannot be used to attack or freeze the page

- Why it's hard: bodies come from strangers, are up to 1 MB, and can be nested thousands of levels deep. A recursive renderer can blow the stack or create hundreds of thousands of DOM nodes. Keys such as `__proto__` and values holding `<script>` must show up as text.
- Options considered: (1) render `JSON.stringify(body, null, 2)` only (safe but hard to navigate); (2) a recursive React tree over the parsed object; (3) a pure builder that turns the parsed value into a capped node list (depth 32, 2000 nodes, `Object.keys` only), and a renderer that walks the nodes and prints text.
- Decision and why: (3), keeping Raw as the full fallback. The builder stops descending at the depth cap and stops adding children at the node cap, and records how many entries were left out, so the UI says "+N more (see Raw)". Everything is rendered as React text.
- Proof: `frontend/src/lib/jsonTree.test.js` › `caps depth without recursing further (deeply nested input never overflows)` (5000 levels), `caps the node count`, `treats __proto__ and constructor keys as plain labels`; `frontend/src/components/requests/JsonTree.test.jsx` › `renders markup in keys and values as text, never as HTML`.
- Commit: b446caf

### Search over stored webhooks without a ReDoS or an unbounded scan

- Why it's hard: people want to find "the request with payment.failed in the body", which is a substring match over large text. A text index does not match substrings or punctuation well, and putting user input into `$regex` lets `(a+)+$` stall the database. Search also has to page while new requests keep arriving.
- Options considered: (1) a MongoDB text index (word-based: misses `payment.failed`, ids and paths); (2) user regex with a timeout; (3) escape the input into a literal and scope every query to one bin, whose size is capped, plus a server-side time limit.
- Decision and why: (3). `escapeRegex` makes every metacharacter literal, so matching is a linear substring check. Every query starts with `binSlug` (indexed) and a bin holds at most 5000 requests, so the worst case is bounded. `maxTimeMS(2000)` turns anything slower into `503 SEARCH_TIMEOUT`. Paging uses the seq cursor in both sort directions. The export uses the same filter builder.
- Proof: `backend/tests/unit/requestFilter.test.js` › `turns a catastrophic-backtracking pattern into a fast literal`; `backend/tests/integration/requests.integration.test.js` › `searches path and body as a literal` (`.*` and `(a+)+$` match nothing).
- Commit: ff647ae

### Free CSV export that cannot attack the person who opens it

- Why it's hard: every cell comes from whoever sent the webhook. A User-Agent of `=HYPERLINK(...)` or `=cmd|...` runs as a formula when the CSV is opened in Excel or Sheets. Exports can also be large (thousands of bodies up to 1 MB each).
- Options considered: (1) build the whole file in memory with a CSV library; (2) stream from a MongoDB cursor and write each row with our own cell encoder.
- Decision and why: (2), with no new dependency. Text cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` (OWASP's advice); numbers we write ourselves are left alone. RFC 4180 quoting, a UTF-8 BOM for Excel. JSON and HAR are streamed the same way, with backpressure (`drain`), and an error after the first byte cuts the connection so a half file never looks complete.
- Proof: `backend/tests/unit/exporters.test.js` › `neutralises a formula`; `backend/tests/integration/export.integration.test.js` › `exports CSV with formula injection neutralised`; `m10Edges` › `streams a larger export as valid JSON in order`.
- Commit: b54eb0a

### Retention with sliding expiry, "never", and pins

- Why it's hard: MongoDB's TTL index deletes by a date field, but each bin picks its own expiry, "never" must mean no deletion, pinned requests must survive both the cap and the expiry, and changing the setting has to apply to requests already stored. A request with no expiry would also outlive its bin.
- Options considered: (1) one fixed TTL on `receivedAt` (cannot vary per bin); (2) a per-document `expiresAt` that is null for "never" and for pins, recomputed in one pipeline update when the setting changes, plus a sweep for requests of deleted bins.
- Decision and why: (2). Each hit slides the bin's `expiresAt` in the same atomic `$inc` that takes the seq. Changing the expiry runs one `updateMany` with an aggregation pipeline (`receivedAt + ms`) instead of loading documents. Lowering the cap prunes at once. `cleanupService` deletes requests whose bin is gone, on an unref'd timer that never overlaps itself.
- Also found by a test before commit: `EXPIRY_MS[mode] ?? default` turned "never" (`null`) into the 7-day default. It now checks the key with `Object.hasOwn`.
- Proof: `backend/tests/integration/retention.integration.test.js` (all modes, pins, cap, sliding, sweep timer); `backend/tests/unit/retention.test.js` › `returns null for 'never'`.
- Commit: 3f40da3

### Redaction that really happens before anything else sees the data

- Why it's hard: the secret must not reach MongoDB, the live stream, exports, cURL, diff or a templated reply, yet the signature check needs the original bytes. Paths come from users, so they must not walk into `__proto__`, and an array's own `length` property is not data.
- Options considered: (1) mask when reading (every view must remember to do it); (2) mask once at ingest, after the signature check and before the save and the stream event.
- Decision and why: (2). `redactRecord` copies only the containers on the way to a match. It masks headers, `parsedBody` and `rawBody`: JSON is written back compactly, forms are rebuilt. Path segments are validated on save, `*` matches one level, arrays take only numeric indexes, and keys are written with `defineProperty` so `__proto__` stays data. Because every view reads the stored document, none of them needs its own masking.
- Proof: `backend/tests/integration/redaction.integration.test.js` › `never lets a secret reach the database, the live stream, export, curl or diff`, `checks the signature on the original bytes`; `m10Edges` › `a templated reply cannot echo a redacted header`; `backend/tests/unit/redact.test.js` › `never follows or writes prototypes`.
- Commit: f5ea276

### Forwarding to localhost without opening an SSRF hole

- Why it's hard: people want captured webhooks delivered to `http://localhost:3000` on their own machine. The server cannot reach that, and must not: its outbound HTTP goes through `safeFetch`, which blocks private addresses on purpose. Forwarding from the browser solves reachability, but brings new risks. A target that is itself a bin creates an endless loop. A burst of webhooks can hammer the target. Loading older pages or switching forwarding on must not re-send history.
- Options considered: (1) server-side forwarding with an exception for private targets (re-opens SSRF on a public server); (2) wait for the M12 CLI; (3) browser-side `fetch` with guards.
- Decision and why: (3), with M12's CLI still the answer for when the tab is closed. Each new request is sent with its method, headers and body. Headers the browser forbids or controls are dropped, as are hop-by-hop and proxy headers. GET and HEAD go without a body, and binary bodies are base64-decoded. Guards:
  - **Loops:** any URL on the API origin under `/hook/` is refused.
  - **History:** only requests with a seq above a baseline are sent. The baseline moves up while forwarding is off, so "Load older" and switching on never re-send history.
  - **Load:** at most 4 requests in flight. More than 60 in a minute switches forwarding off and says so.
  - **Timeouts and cleanup:** each fetch has a 15s timeout, and in-flight fetches abort on unmount or a bin change.
  - **CORS:** CORS failures are reported plainly ("blocked or unreachable"), because the browser hides the reason on purpose.
- Also found while writing it: a second effect that reset the baseline when forwarding was switched on ran after the forwarding effect, so the first new request became the baseline and was silently skipped. That effect was removed. Test: `switching on starts from now: the first new arrival is sent, nothing earlier`.
- Proof: `frontend/src/hooks/useBrowserForward.test.js` (backlog never sent, older pages never sent, concurrency cap, flood trip, abort on unmount); `frontend/src/lib/browserForward.test.js` › `refuses any Hooksmith hook URL, so forwarding cannot loop`.
- Commit: f730297

### Queue races, poison jobs, and head-of-line blocking in a Mongo-backed worker

- Why it's hard: multiple workers (or overlapping ticks) must never execute the same queued rule action twice, a crashed worker leaves a job stuck in `running`, a permanently failing target (`ECONNREFUSED`) must not retry forever, and one rule hitting its concurrency or `ratePerMin` cap must not stall other rules' jobs behind it.
- Options considered: (1) `find()` pending jobs then `updateOne()` to lock them (classic check-then-act race); (2) atomic `findOneAndUpdate` claim with per-rule exclusion filters, stale-lock recovery, exponential backoff with jitter, and `dead` status past `maxRetries`.
- Decision and why: (2). `claimNextJob` atomically transitions one due `pending` job to `running` and increments `attempts`. Each tick first recovers `running` locks older than `STALE_LOCK_MS` (60s), tracks per-rule running counts + a token-bucket `RuleRateLimiter`, and excludes throttled `ruleId`s via `{ ruleId: { $nin: [...] } }` so other rules keep moving. A unique `{ requestId, ruleId, actionIndex, rerunKey }` index keeps capture enqueueing idempotent while `rerunKey` enables intentional re-runs. Failures schedule `nextRetryAt` with jittered exponential backoff until `attempts > maxRetries` moves the job to `dead`, where `POST /api/jobs/:id/retry` resets its retry budget.
- Proof: `backend/tests/unit/queueService.test.js` › `never double-claims a job across concurrent workers`, `recovers stale locks past STALE_LOCK_MS`, `retries with backoff up to maxRetries and then marks dead`; `backend/tests/unit/queueLimiter.test.js` › `caps concurrent runs per rule while letting another rule proceed`; `backend/tests/integration/m11Acceptance.integration.test.js`.
- Commit: 31f70fc / cc1d5df

### A worker must not finish a job it no longer owns

- Why it's hard: stale-lock recovery is what makes the queue survive a crashed worker, but it also means a slow worker can come back after its job was handed to someone else. Updating by `_id` alone let the slow worker's late result overwrite the new run, so a job could show `done` while it was being retried, or the reverse.
- Options considered: (1) a long lock timeout (only makes the window rarer); (2) a separate lease/version field; (3) use the claim's own `lockedAt` as the lease: finish only with `{_id, status: 'running', lockedAt}`.
- Decision and why: (3). The claim already writes `lockedAt`, so it doubles as a fencing token with no schema change. A late finisher matches nothing, gets `null` and logs "Job lock lost" instead of writing. The same review made deleted requests terminal (no pointless retries) and gave finished jobs a 7-day TTL.
- Proof: `backend/tests/integration/m11Hardening.integration.test.js` › `a worker whose lock was taken over cannot finish the job`.
- Commit: 21ef14e

### Rate limits that protect the catcher without breaking it or the test suite

- Why it's hard: the catcher must keep accepting real webhooks, yet one noisy sender must not fill a bin or the database. A per-IP limit on its own would cap a busy bin that many providers share; a per-bin limit on its own lets one sender starve everyone else. The UI must be able to read `Retry-After` across origins. And the app was a module-level singleton, so tests could not use small limits without throttling the 700+ existing tests.
- Options considered: (1) `express-rate-limit` (another dependency, and a wall clock that tests would have to wait on); (2) our own fixed-window counter with an injected clock; (3) a token bucket like the queue's `RuleRateLimiter` (smoother, but harder to explain as a `Retry-After`).
- Decision and why: (2). `lib/rateLimiter.js` is about 50 lines. Windows sit in a `Map` in insertion order, so ended windows are swept from the front, and a cap on keys stops a flood of new IPs from growing memory. The catcher key is `IP|slug` (slug lowercased, so changing case cannot open a new window), the API key is the IP, and bin creation has its own daily window. Health checks, live streams and preflights are not counted. The limiters run after CORS, which exposes `Retry-After`, and before any body is read. `app.js` became `createApp(guards)`, still exporting `app` built from env. Limits default to off under `NODE_ENV=test`, so the existing suite is untouched, and `hardening.integration.test.js` builds apps with tiny limits and a fake clock.
- Proof: `backend/tests/unit/rateLimiter.test.js` (window rollover, `Retry-After` of at least 1 s, key cap); `backend/tests/integration/hardening.integration.test.js` › `catcher: 429 + Retry-After past the limit, and the refused hit is not stored`, `API: 429 past the limit, with CORS and Retry-After exposed to the UI`, `bin creation: the daily limit refuses the next bin…`; `ownership.integration.test.js` (all 17 token routes × 3 bad tokens, state unchanged).
- Commit: `feat(backend): add rate limiting, bin-creation limiter, blocked-ip list and bin deletion with ownership tests`

### Stopping automation rule loops without blocking legitimate chains

- Why it's hard: an automation rule (`forward`, `http_request`, or `notify`) sends HTTP requests out of Hooksmith. Rejecting `PUBLIC_BASE_URL/hook/...` at save time blocks direct self-loops, yet a rule can still bounce through a proxy, custom domain, or second webhook handler back into another bin. Blocking all outbound Hooksmith-like paths would break legitimate multi-stage pipelines or forwarding between two different services.
- Options considered: (1) check only the target URL at save time (`isOwnHookUrl`); (2) block any request carrying a Hooksmith header after 1 hop; (3) combine save-time `isOwnHookUrl` rejection with a hop-count header (`x-hooksmith-hops`, `MAX_RULE_HOPS = 3`) incremented on every outbound action and enforced in `enqueueMatchingRules`.
- Decision and why: (3). Save-time validation stops obvious self-loops immediately with a `400` error, while `x-hooksmith-hops` bounds indirect chains through external domains or proxies to at most 3 hops. Unreadable or redacted `x-hooksmith-hops` headers are treated as `MAX_RULE_HOPS` (`readHops` in `lib/headers.js`) so stripping or corrupting the header cannot re-arm a loop.
- Proof: `backend/tests/integration/securityReview.integration.test.js` › `finding 5: rule actions cannot loop through Hooksmith` (`PUBLIC_BASE_URL/hook/...` rejected with 400; hop count propagated as `'2'`; async actions skipped at `MAX_RULE_HOPS` and on `'garbage'`).
- Commit: 6c477ff

### Pinning DNS in `safeFetch` without adding dependencies

- Why it's hard: `ssrfGuard.checkTarget` checks every DNS record for a hostname, then `globalThis.fetch` runs a second DNS resolution to open the socket—leaving a DNS-rebinding TOCTOU window. Node's built-in `fetch` has no `dns` option, and `undici` is not a direct production dependency of `backend/` (so `import('undici')` fails on a clean Node 20 `--omit=dev` build even when hoisted in dev).
- Options considered: (1) add `undici` as a dependency for `Agent({ connect: { lookup } })`; (2) rewrite the URL host to the checked IP and set a `Host` header (breaks HTTPS SNI and TLS certificate checks); (3) use Node's built-in `node:http` / `node:https` with `agent: false` and a `makePinnedLookup(addresses)` callback, wrapped in a standard Web `Response` via `Readable.toWeb`.
- Decision and why: (3). Keeping the original `hostname` on `https.request` preserves TLS SNI and certificate validation while `makePinnedLookup` hands `net.connect` only the addresses `checkTarget` already verified—zero extra DNS queries and zero new dependencies. Disabling socket pooling (`agent: false`) prevents reusing sockets across targets, and keeping `BAD_PORTS` preserves `BLOCKED_PORT` behavior.
- Proof: `backend/tests/unit/safeFetch.test.js` › `pins the validated DNS addresses so a second lookup cannot rebind to localhost` (failed before the fix by reaching `127.0.0.1`), `makePinnedLookup` unit tests; `backend/tests/unit/ssrfGuard.test.js` › `allows a hostname that resolves only to public addresses and returns them for pinning`.
- Commit: `fix(backend): pin validated DNS addresses in safeFetch and guard deferred job release`

### Semantic token cutover, AA contrast, and self-hosted fonts without breaking component tests

- Why it's hard: migrating ~40 screens and 9 configuration dialogs incrementally in separate commits (`Phases 2–7`) means half-migrated dark mode renders broken surfaces unless legacy classes stay readable mid-flight, `#FF6B2C` fails WCAG AA for small text on `#FFFFFF` light mode (~2.95:1), external font CDNs add runtime latency/CLS, and swapping custom `<div role="dialog">` shells or `<button>` chips can silently break React Testing Library role queries (`getAllByRole('button')`, `aria-selected`, `aria-label="Close"`, `<form>` submit handlers).
- Options considered: (1) convert every component in one giant PR; (2) load Google Fonts via `<link>`; (3) ship self-hosted `.woff2` fonts (`JetBrains Mono` plus a sans face: `Inter` in this change, `IBM Plex Sans` since `f75f097`), add a temporary `LEGACY-DARK-SHIM` variable override block in `html.dark` deleted in Phase 7 after grep verification, use `#C8430C` light accent (4.86:1 on white) alongside `#FF6B2C` dark accent (`#0B0B0C` text, 6.8:1), and preserve ARIA contracts (`role="radio"` filter chips, `Panel` `as` prop for semantic `<form>`, HTML `form={formId}` links for shared `Modal`/`Sheet` footers).
- Decision and why: (3). Every phase shipped with the Vitest suite green and isolated Vercel compatibility (`frontend/src/lib/templating.js`), leaving zero raw `slate-*`/`indigo-*`/`violet-*`/`purple-*` utilities anywhere in `frontend/src` once the shim was removed. Later change: `f75f097` replaced Inter with self-hosted IBM Plex Sans and the orange accents with the monochrome palette; the shim approach and ARIA contracts are unchanged.
- Proof (re-run on `main`, 14 Dec 2026): `npm test` (`81` frontend test files / `450` tests, `814` backend tests, `19` CLI tests), `npm run lint`, `npm run format:check`, `npm run build -w frontend`, and zero-match color-class audit across `frontend/src/`.
- Commit: `72f35df`, `7a65cf9`, and pending phase commits (Phases 4–7).

### Opening the newest request on desktop without stealing the one being read

- Why it's hard: an empty "Select a request" pane wastes half the workspace on desktop, but the inbox is live: if the inspector simply showed "the newest request", every SSE arrival would swap out the request the user is reading. Phones stack the list above the inspector, so auto-opening there would scroll the list away. The check also has to be a hook, and the workspace has early returns (`notFound`, `loading`) that hooks must sit above.
- Options considered: (1) derive `selected = selectedId ?? shown[0]` (swaps on every arrival); (2) select the first request once on mount (misses bins that start empty and fill live); (3) an effect that sets `selectedId` to the first listed request only while `selectedId` is null and the viewport is at least 1024px.
- Decision and why: (3). Once something is selected the effect is inert, so new arrivals never replace it; Clear and Delete reset `selectedId` to null, which picks the next newest. `useMediaQuery` returns false where `matchMedia` is missing, so the behaviour is desktop-only and safe in old browsers. The effect computes the first id from `inbox`/`search`/`sort` directly so it sits above the early returns.
- Proof: `frontend/src/pages/BinWorkspace.test.jsx` › `shows the hook URL and the captured requests` (jsdom's 1024px window opens the newest), `leaves the inspector empty on narrow screens until a request is picked`; `frontend/src/hooks/useMediaQuery.test.js`.
- Commit: `feat(frontend): declutter workspace top bar and inspector, refresh tour and demo GIF`
