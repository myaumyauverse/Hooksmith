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
