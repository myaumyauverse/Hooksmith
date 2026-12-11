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

- Goal / prompt used:
- What Code0 produced:
- What I independently verified (commands, tests, manual checks):
- Bugs / issues I found or fixed:
- Final outcome (files, commit hash):

### Task 3: replayService.js refactor

- Goal / prompt used:
- What Code0 produced:
- What I independently verified (commands, tests, manual checks):
- Bugs / issues I found or fixed:
- Final outcome (files, commit hash):

### Task 4: Security/concurrency review of safeFetch/ssrfGuard

- Goal / prompt used:
- What Code0 produced:
- What I independently verified (commands, tests, manual checks):
- Bugs / issues I found or fixed:
- Final outcome (files, commit hash):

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
