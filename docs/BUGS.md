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
