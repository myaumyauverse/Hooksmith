# Code0 Usage Log

> Why this file exists: records each task done with the Code0 VS Code extension and what was independently verified (PROJECT_SPEC.md §9). Code0 tasks are done by the human, not by Claude Code.

### Task 1: Understand captureService + hookController flow

- Goal / prompt used:
- What Code0 produced:
- What I independently verified (commands, tests, manual checks):
- Bugs / issues I found or fixed:
- Final outcome (files, commit hash):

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
- Final outcome (files, commit hash): `backend/tests/integration/hook.integration.test.js`, commit HASH_PLACEHOLDER
