# Code0 Usage Log

> Why this file exists: records each task done with the Code0 VS Code extension and what was independently verified (PROJECT_SPEC.md §9). Code0 tasks are done by the human, not by Claude Code.

### Task 1: Understand captureService + hookController flow

- Goal / prompt used: explain step by step what happens when `POST /hook/<slug>` arrives (middleware order, raw body parsing, bin lookup, atomic seq, save, pruning, response) with file and line for each step, draw it as a Mermaid flowchart, and list what could make a capture fail. Prompt in `docs/CODE0_PLAYBOOK.md`.
- What Code0 produced: a step table with file:line references (mostly correct), a Mermaid flowchart, and a failure-point table. Also used:
  - **Graph** (`docs/screenshots/code0/code-graph.png`): file dependency graph coloured by folder. Checked against the code: `hookRoutes → binService` (the `loadBin` lookup), `hookController → captureService`, `captureService → Bin / CapturedRequest / parseBody`, and nothing in `lib/` or `models/` depends back on routes or controllers, which matches the `routes → controllers → services → models` rule.
  - **Functions** (`docs/screenshots/code0/functions.png`): CodeZero grouped the repo into 12 named features and shows each as entry files → files they go through. Feature naming first failed ("OpenRouter returned an empty answer", free quota used up) and worked after switching the agent to Claude.
- What I independently verified (commands, tests, manual checks):
  - Checked every file:line reference against the code. Six were wrong or incomplete:
    1. cited `backend/src/lib/mongoose.js`, which does not exist (the unique index is in `models/CapturedRequest.js`)
    2. middleware order started at the router and skipped `helmet` and `pino-http` (`app.js:14-15`), which run first
    3. flowchart ended in "client receives 200"; the status is `bin.response.status`, configurable per bin
    4. a "parseBody error" row; `parseBody` never throws, the retry in `saveRecord` is for MongoDB rejecting parsed keys
    5. said duplicate seq can happen "if two requests slip past nextSeq"; `$inc` is atomic, the unique index is only a backstop
    6. said a bin _expiring_ after lookup breaks `nextSeq`; expiry alone is harmless (`findByIdAndUpdate` ignores `expiresAt`), but _deletion_ in that window crashes it (see bugs)
  - Omissions: pruning errors are caught and logged without failing the capture; MongoDB being down gives a 500.
  - Runtime check of the order (run through Claude Code at my request, output reviewed by me): temporary `console.log` at `loadBin`, controller start, `nextSeq`, `saveRecord` and before the response, then `npm test -- hook.integration -t "malformed"`. Output: 1 loadBin → 2 controller (body 9 bytes = `{bad json`) → 3 nextSeq → 4 saveRecord → 5 sending response, matching Code0's order. Logs removed with `git checkout backend/src`.
- Bugs / issues I found or fixed: deleting a bin between `loadBin` and `nextSeq` crashed with `TypeError` (500 instead of 404). Reproduced with a failing test, fixed in commit 3f9e44a, logged in `docs/BUGS.md`.
- Final outcome (files, commit hash): corrected pipeline diagram in `docs/ARCHITECTURE.md`; fix 3f9e44a

### Task 2: diffService.js

- Goal / prompt used: implement `backend/src/services/diffService.js`: `diffRequests(a, b)` returns `{ added, removed, changed, unchanged, headerDiff }` with dot paths, recursing into nested objects and arrays, handling `null`, type changes and array length changes, no external libraries, with unit tests. Prompt in `docs/CODE0_PLAYBOOK.md`. Agent: Code-Zero, model Opus 5.5 (the provider picker read "Claude (not found)" although it answered normally).
- What Code0 produced: a plan first (Plans & Tasks), revised once after my review, approved by me, then run in Coffee Mode (3 minutes, 3 sub-tasks):
  - `diffService.js`: `diff(a, b)` and `diffRequests(a, b)`. Own keys only (`Object.keys` / `Object.hasOwn`, never `in`); arrays by index; a type change (`null` vs `{}`, `"1"` vs `1`) is one `changed` entry with no recursion below; `Object.is` for primitives; past depth 64 the rest is compared as one value inside a try/catch, so `diff()` never throws; body = `parsedBody`, else `rawBody`; header names lowercased with `Object.fromEntries`.
  - `diffService.test.js`: 24 tests, written before the service (the suite first failed with "Cannot find module").
  - `docs/BACKLOG.md`: the dotted-key ambiguity (`{"a.b":1}` and `{"a":{"b":1}}` both give `a.b`) recorded as accepted.
  - Decisions it made on its own (all listed in its report): also exports `diff` and `MAX_DEPTH`; added/removed subtrees reported once at their key; empty containers on both sides kept as `unchanged`; `undefined` counts as absent; `0` vs `-0` counts as changed; past depth 64 key order matters; a non-object `headers` is treated as `{}`.
- My review of its plan, before approving (screenshots `diff-1-plan.png`, then `diff-3-revised-plan.png`):
  1. Its depth guard relied on `JSON.stringify`, which is itself recursive and throws `RangeError` on very deep input (and `TypeError` on BigInt), so the guard could still crash. I asked for a try/catch that reports one `changed` entry. Fixed, with a BigInt test.
  2. It did not mention `__proto__`. A `JSON.parse`'d body can have an own `"__proto__"` key, and a lookup on the side that lacks it returns `Object.prototype`. I asked for own-key checks only and a test. Fixed, plus a test for a `__proto__` header.
  3. I asked for the dotted-key ambiguity to go to the backlog. Done as a third sub-task.
- What I independently verified (run through Claude Code at my request; I reviewed the output):
  - `npm test` → 495/495 backend and 169/169 frontend before M9 continued; `npm run lint` and `format:check` clean.
  - Playbook check: my own cases in `backend/tests/unit/diffService.mine.test.js`, written from the playbook list without reading Code0's test file: `null` vs `{}`, `[1,2]` vs `[1,2,3]` (and the reverse), `"1"` vs `1`, nested arrays of objects (`items.1.sku`), identical inputs, header name case. Each states the full expected result. All 6 pass.
  - Mutation checks on `diffService.js` (each reverted from a backup, since the file was not committed yet):

    | Mutation                                 | Tests that failed                                             |
    | ---------------------------------------- | ------------------------------------------------------------- |
    | `Object.hasOwn(obj, key)` → `key in obj` | the 2 `__proto__` tests (body key, header)                    |
    | try/catch removed from `sameWhole`       | "reports one change when the whole-subtree comparison throws" |
    | `Math.max` → `Math.min` for array length | "array grows" and "array shrinks"                             |
    | depth guard removed                      | the 10,000-level test and the throwing-comparison test        |

    Every mutation was caught, and only by the tests meant for it.
- Bugs / issues I found or fixed: no bug in the final code. Two design gaps found in review of the first plan (depth guard could still throw; `__proto__` not handled), both fixed by Code0 before any code was written. Tool quirks: the chat tab and work item were titled "Scaffold hook integration tests" (Code0 reused the Task 5 tab name), so the Tasks panel shows two items with that title; the 3 sub-tasks live inside the newer one.
- Final outcome (files, commit hash): `backend/src/services/diffService.js`, `backend/tests/unit/diffService.test.js`, `docs/BACKLOG.md`, commit a682486; my checks in `backend/tests/unit/diffService.mine.test.js`. Screenshots in `docs/screenshots/code0/`: `diff-1-plan.png` (first plan), `diff-2-tasks-pending.png` (waiting for approval), `diff-3-revised-plan.png` (plan with my decisions), `diff-4-done.png` (Tasks panel), `diff-5-report.png` (its report and own decisions), `git-workspace.png` (Git Tree with the Code0 commit and the M9 commits).

### Task 3: replayService.js

- Goal / prompt used: implement `backend/src/services/replayService.js`: `replayRequest(capturedRequest, { targetUrl, overrideHeaders, overrideBody })` sends only through `lib/safeFetch.js`, aborts after a timeout, strips hop-by-hop headers (`lib/headers.js`), returns `{ status, latencyMs, headers, bodySnippet, error }` without throwing, and appends to `replayHistory`. Unit tests required. Prompt in `docs/CODE0_PLAYBOOK.md`.
- What Code0 produced: a plan first (Plans & Tasks, 3 tasks), approved by me, then run in Coffee Mode:
  - `replayService.js`: merges overrides over captured headers (case-insensitive), drops `HOP_BY_HOP` plus `expect`, decodes binary bodies from base64, sends via `safeFetch` with a 10s timeout, saves history with one `$push` + `$slice: -50`, logs and ignores a failed history write.
  - `replayService.test.js`: 24 tests against a local HTTP server and the in-memory DB (written before the service).
  - Decisions it made on its own (all listed in its report): it used safeFetch's own `AbortController` instead of a second one, capped the history at 50, added a third `options` argument (`timeoutMs`, `allowPrivate`, `fetchImpl`) for tests, and added the `INVALID_REQUEST` and `REPLAY_FAILED` codes.
- What I independently verified (commands, tests, manual checks). Run through Claude Code at my request; I reviewed the output:
  - `npm test` → 460/460 backend and 165/165 frontend pass; `npm run lint` clean.
  - Playbook check: a script calling `replayRequest` with an in-memory MongoDB (not the browser):
    - replay to `http://127.0.0.1:59999` → `ECONNREFUSED` in 9 ms, no crash
    - replay to a server that answers after 15s → `TIMEOUT` after 10003 ms
    - both saved in `replayHistory` as `["ECONNREFUSED","TIMEOUT"]`
  - Mutation checks on `replayService.js` (each reverted with `git checkout`):
    - B: removed `$slice: -REPLAY_HISTORY_MAX` → only "keeps only the newest 50 entries" failed
    - C: removed the try/catch around the history write → only "still returns the result when the history write fails" failed
    - A: stopped stripping hop-by-hop headers in the service → **no test failed** (see issues below). With the same stripping also disabled in `safeFetch`, "strips hop-by-hop headers and expect" failed.
- Bugs / issues I found or fixed:
  - Test gap, not a bug: hop-by-hop headers are stripped twice, in `replayService` and again in `safeFetch.sanitizeHeaders`. The tests only see what reaches the target, so they cannot tell when the service's own stripping is missing. Behaviour stays safe because `safeFetch` is the last layer. Kept both layers on purpose (the M11 actions will call `safeFetch` directly).
  - One test command was refused by Code0's sandbox because it contained `$`. It re-ran the command without it.
  - `format:check` failed on long lines. The plan did not allow `prettier --write`, so it rewrapped the lines by hand, which took two rounds.
- Final outcome (files, commit hash): `backend/src/services/replayService.js`, `backend/tests/unit/replayService.test.js`, commit f33c9d3. Plans & Tasks screenshots: `docs/screenshots/code0/plans-tasks-1-plan.png` (the plan), `plans-tasks-2-tasks.png` (the 3-task tree), `plans-tasks-3-done.png` (the report after the run).

### Task 4: Security/concurrency review of safeFetch/ssrfGuard

- Goal / prompt used: act as a security reviewer over `backend/src/lib/safeFetch.js`, `backend/src/lib/ssrfGuard.js` and `backend/src/services/queueService.js` to find SSRF bypasses, double-claim races, and poison jobs, with reproduction tests. Prompt in `docs/CODE0_PLAYBOOK.md`. Agent: NVIDIA: Nemotron 3 Ultra (fallback when Recursive: Flint 1.1 was busy).
- What Code0 produced: 13 findings (`SSRF-1..5`, `SF-1..4`, `QS-1..6`) with reproduction snippets and a proposed fix table.
- What I independently verified (commands, tests, manual checks) and rejected false positives:
  - **Real — `SSRF-1` / `SF-1` (DNS rebinding TOCTOU):** confirmed by a failing test in `safeFetch.test.js` (`http://localhost:<port>/echo` with `allowPrivate: false` and a lookup returning `93.184.216.34` still connected to `127.0.0.1` via unpinned `fetch`). Also rejected Code0's suggested fix (`"Node 18+ fetch supports dns option"` — no such option exists; `undici` is not in `backend/package.json` on Node 20 production). Pinned the checked addresses using Node's built-in `node:http` / `node:https` `lookup` callback instead.
  - **Real (minor defense-in-depth) — `QS-6` (`releaseDeferredJob`):** `releaseDeferredJob` updated by `_id` without checking `ownedBy(job)`. In practice it runs immediately after `claimNextJob` in `tick()` (not 60s later, and Code0 had to call an unexported function with backwards clock skew), but adding `ownedBy(job)` makes it consistent with `completeJob` and `failJob`.
  - **False positive — `SSRF-2` / `SSRF-3` (IPv6 `::ffff:0:0/96`, `::a.b.c.d`, NAT64 `64:ff9b::/96`, `%` zone IDs):** `ssrfGuard.js` already strips zone IDs and checks all three embedded IPv4 prefixes (and `new URL()` rejects `%` in IPv6 URLs). Added Code0's extra hex/zone-ID cases to `ssrfGuard.test.js` as additional proof; all passed before any code change.
  - **False positive — `SSRF-4` / `SF-2` (custom `fetchImpl` auto-redirects):** `safeFetch` hardcodes `redirect: 'manual'` and checks every hop; `fetchImpl` is only a test seam. (`SSRF-5`, `SF-3`, `SF-4` were already marked safe by Code0 itself.)
  - **False positive — `QS-1` (`recoverStaleLocks` vs `claimNextJob`):** `recoverStaleLocks` only resets jobs `running` longer than `STALE_LOCK_MS` (60s, vs 10s `safeFetch` timeout), `claimNextJob` only claims `pending`, and `ownedBy` already prevents slow workers from overwriting a newer run (tested in `m11Hardening.integration.test.js`). Code0 only triggered it by overriding `staleMs: 4000`.
  - **False positive — `QS-2` (multi-process `RuleRateLimiter`) & `QS-5` (side effects on retry):** already documented in `docs/LIMITATIONS.md` (single-process worker; at-least-once delivery requires idempotent targets).
  - **False positive — `QS-3` (prototype pollution via `Job.action`) & `QS-4` (50MB payload OOM):** `ruleSchemas.js` uses `strictObject` with a 100KB action body cap and `express.json({ limit: '256kb' })`, and `actionRunner.js` reads only explicit fields (never `Object.assign({}, job.action)`—Code0 mocked a `vulnerableExecute` function and bypassed the API via `Job.create()`).
- Bugs / issues I found or fixed: DNS rebinding TOCTOU in `ssrfGuard.js` + `safeFetch.js`, and missing `ownedBy` filter in `releaseDeferredJob` (`queueService.js`). Logged in `docs/BUGS.md`.
- Final outcome (files, commit hash): `backend/src/lib/ssrfGuard.js`, `backend/src/lib/safeFetch.js`, `backend/src/services/queueService.js`, `backend/tests/unit/{ssrfGuard,safeFetch,queueService}.test.js`, `docs/BUGS.md`, `docs/LIMITATIONS.md`, `docs/PROBLEMS_SOLVED.md`. Screenshots: `docs/screenshots/code0/task4-review.png` and `docs/screenshots/code0/task4-git-workspace.png`.

### Task 5: Catcher integration test scaffold

- Goal / prompt used: scaffold `backend/tests/integration/hook.integration.test.js` (Jest ESM + Supertest) covering all methods, malformed JSON, empty body, 413, unknown slug 404, sub-path, seq order and pruning. Prompt in `docs/CODE0_PLAYBOOK.md`.
- What Code0 produced: 13 tests in one file, no source changes. It took several attempts:
  - wrote `(/hook/${slug})` without backticks, so JS parsed it as a regex; its first "fix" added TypeScript (`as string`) to a JS file
  - used `method` inside `it.each` without declaring it as a parameter
  - called `PUT /api/bins/:slug` to set retention, a route that doesn't exist yet (the pruning test stored 12 instead of 10), then switched to `Bin.updateOne`
  - imported a non-existent `models/index.js`
  - claimed tests "must be run with NODE_OPTIONS=--experimental-vm-modules"; wrong for `npm test`, which already sets it in `backend/package.json`
  - tried to use Coffee Mode, which was blocked because no plan had been approved
- What I independently verified (commands, tests, manual checks):
  - `npm test` → 115/115 pass; `npm run lint` and Prettier clean; `git status` showed only the new test file.
  - Mutation checks (each reverted with `git checkout`):
    - A: disabled pruning in `captureService.js` → only "prunes oldest requests" failed (12 stored, expected 10)
    - B: `parseBody` throws on bad JSON → only "stores malformed JSON body" failed (500 instead of 200). My first attempt at this mutation was invalid JS (suite failed to load), so I re-ran it with a valid one.
    - C: hard-coded `path: '/'` in `hookController.js` → only "captures sub-path" failed
- Bugs / issues I found or fixed: no bugs in the app. Gap in the tests: the 404 test checks only the status, not the JSON `BIN_NOT_FOUND` body.
- Final outcome (files, commit hash): `backend/tests/integration/hook.integration.test.js`, commit d84545b
