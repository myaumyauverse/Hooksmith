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
