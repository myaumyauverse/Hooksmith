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
