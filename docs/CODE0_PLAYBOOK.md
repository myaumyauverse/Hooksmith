# Code0 Playbook

> Why this file exists: Code0 (the "CodeZero" VS Code extension) use is graded (15% + 5% understanding).
> Claude Code clears its context after each milestone, so the schedule and prompts live here, not in a chat.
> Claude Code must check this file at the start of every milestone and remind the human of any Code0 step due.

## Setup (once)

1. Make sure a supported agent CLI (`claude`, `codex`, `copilot` or `cursor-agent`) is on PATH and signed in. CodeZero does not ship its own agent.
2. Install "CodeZero" (publisher Frigga Labs) from the Marketplace. Open it from the Activity Bar.
3. Sign in to a Frigga account, verify the OTP, pick an organisation, then select this repo. Wait for indexing to finish.
4. If something breaks: View → Output → "CodeZero" channel. Command Palette → "CodeZero: Check for Updates".

## Features to use beyond chat (and show in the README)

| Feature                 | What to do with it                                                                                            | Evidence to keep                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Code Graph**          | View how `routes → controllers → services → models` connect; check the impact before editing `captureService` | Screenshot → `docs/screenshots/code0/code-graph.png` |
| **Feature Mapping**     | Start from the "catch a webhook" feature and trace it through files                                           | Screenshot + use in `ARCHITECTURE.md`                |
| **Plans & Tasks**       | Ask for a plan with tasks for `replayService` / `diffService` before coding                                   | Screenshot of the plan                               |
| **Git Workspace**       | Review the commit graph, diffs and blame after each Code0 task                                                | Screenshot showing your Code0 commits                |
| **Choosing your agent** | Note which agent answered each task (header of the chat)                                                      | Mention it in `CODE0_LOG.md`                         |

Avoid **Coffee Mode** for graded tasks: you must review each step to explain it later.

## Schedule

| When                                                   | Task                                                                                | Status |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- | ------ |
| M2, after Claude finishes commits 1–6, before commit 7 | **Task 5**: scaffold `backend/tests/integration/hook.integration.test.js`           | [x]    |
| Right after M2                                         | **Task 1**: explain the capture flow + Code Graph / Feature Mapping screenshots     | [x]    |
| Start of M8                                            | **Task 3**: `backend/src/services/replayService.js`                                 | [ ]    |
| Start of M9                                            | **Task 2**: `backend/src/services/diffService.js`                                   | [ ]    |
| M13                                                    | **Task 4**: security/concurrency review of `safeFetch`, `ssrfGuard`, `queueService` | [ ]    |
| M14                                                    | Write README §13 "AI development experience" from `CODE0_LOG.md` + screenshots      | [ ]    |

When you start M2, M8, M9 or M13 tell Claude Code: "Skip the Code0 files, I'll do them."
After each task: fill its block in `docs/CODE0_LOG.md`, commit, tick the box above.

## Prompts

### Task 5: catcher integration tests (M2)

```
Read backend/src/routes/hookRoutes.js, backend/src/controllers/hookController.js,
backend/src/services/captureService.js, backend/tests/helpers/testApp.js (useTestDB)
and backend/tests/helpers/factories.js (createTestBin returns { slug, manageToken }).
Scaffold backend/tests/integration/hook.integration.test.js using Jest (native ESM) and Supertest.
The DB is mongodb-memory-server via the existing globalSetup. Cover:
1. GET, POST, PUT, PATCH, DELETE, OPTIONS to /hook/:slug are all captured (200, stored, correct method)
2. malformed JSON body '{bad json' -> 200, rawBody stored, parsedBody null
3. empty body
4. body over 1MB -> 413 with a JSON error body
5. unknown slug -> 404
6. sub-path /hook/:slug/a/b is captured with the path
7. seq increases in order
8. pruning: create a bin with retention.maxRequests=10, send 12, expect 10 stored and the oldest gone
Do not change any source file. Explain each test in one line.
```

Verify yourself: `npm test`. Then mutation check: break the code on purpose (e.g. make `parseBody`
throw on bad JSON, or remove the pruning call), run `npm test`, confirm the right test fails, revert.
Log which mutation broke which test.

### Task 1: understand the capture flow (after M2)

```
Explain step by step what happens when POST /hook/<slug> arrives: middleware order, raw body
parsing, how the bin is looked up, how seq is assigned atomically, when the record is saved,
when pruning runs, and what is returned. Point to file and line for each step.
Draw the pipeline as a Mermaid flowchart. List anything that could make a capture fail.
```

Also open **Code Graph** and **Feature Mapping** (feature: "capture a webhook") and screenshot them.
Verify yourself: add temporary `console.log` lines at each step, send
`curl -X POST localhost:5000/hook/<slug> -d '{bad json'`, compare the log order with Code0's answer,
note anything it got wrong, remove the logs. Put the corrected Mermaid diagram in `docs/ARCHITECTURE.md`.

### Task 3: replayService.js (M8)

```
Create a plan (Plans & Tasks) first, then implement backend/src/services/replayService.js.
replayRequest(capturedRequest, { targetUrl, overrideHeaders, overrideBody }) must send the request
only through lib/safeFetch.js, abort after a timeout with AbortController, strip hop-by-hop headers
(use lib/headers.js), and return { status, latencyMs, headers, bodySnippet, error } without ever
throwing. Append the result to replayHistory. Add unit tests.
```

Verify yourself: replay to a dead port (`http://127.0.0.1:59999`; not port 1, which fetch refuses as a "bad port" → `BLOCKED_PORT`) → structured error, no crash.
Run a slow server (`node -e "require('http').createServer((q,s)=>setTimeout(()=>s.end('ok'),15000)).listen(4001)"`)
→ timeout error. Read every line and be ready to explain it.

### Task 2: diffService.js (M9)

```
Implement backend/src/services/diffService.js: diffRequests(a, b) returns
{ added, removed, changed, unchanged, headerDiff } with dot paths, recursing into nested objects
and arrays. Handle null, type changes and array length changes. No external libraries. Add unit tests.
```

Verify yourself: write your OWN extra tests before reading its tests: `null` vs `{}`, `[1,2]` vs `[1,2,3]`,
`"1"` vs `1`, nested arrays of objects, identical inputs. Log every bug you find.

### Task 4: security review (M13)

```
Act as a security reviewer. Review backend/src/lib/safeFetch.js, backend/src/lib/ssrfGuard.js
and backend/src/services/queueService.js. Find SSRF bypasses (DNS rebinding, IPv6, decimal/octal IPs,
redirects to private hosts), double-claim races in the job queue, and poison jobs.
For each finding give a test that reproduces it.
```

Verify yourself: turn each claim into a test. Real hole → failing test, fix, log in `docs/BUGS.md`.
False positive → explain why in `CODE0_LOG.md`. Rejecting wrong claims counts as good AI use.

### Optional extras (cheap, good evidence)

- After any bug: "Here is the failing test output: <paste>. Find the root cause, don't patch the symptom."
- Before M14: "Review the README for missing setup steps a fresh user would hit."
- Git Workspace: review the diff of a Code0 commit before pushing.
