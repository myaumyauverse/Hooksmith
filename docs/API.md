# API Reference

> Why this file exists: complete endpoint reference with request shapes, error codes, and curl examples.

Base URL in local dev: `http://localhost:5000` (interactive OpenAPI UI at `GET /api/docs`, spec at `docs/openapi.yaml`).

Error shape for all API errors:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

## Health

`GET /api/health` (unmetered by `RATE_LIMIT_API_PER_MIN`). Returns `200` when MongoDB is connected or `503` when disconnected.

```bash
curl http://localhost:5000/api/health
# {"status":"ok","db":"up","uptime":42}
```

## Create and inspect a bin

`POST /api/bins` (subject to `BIN_CREATE_PER_DAY`, default `20/day/IP`). Optional JSON body: `{ "name"?: string, "alias"?: string }` (`alias`: `3–32` chars of `a-z 0-9 -`, reserved names refused). Returns `201 { "bin": {...}, "manageToken": "<64-hex>" }`. Store `manageToken`: only its SHA-256 hash is kept and it cannot be retrieved again.

```bash
curl -X POST http://localhost:5000/api/bins \
  -H 'Content-Type: application/json' \
  -d '{"name":"Stripe staging","alias":"stripe-staging"}'
```

Errors: `400 VALIDATION_ERROR`, `409 ALIAS_TAKEN`, `429 BIN_CREATE_LIMITED` (`Retry-After`).

`GET /api/bins/:slug` (public: the slug is the read secret). Returns `200 { "bin": { slug, name, hookUrl, response, chaos, signature: { enabled, scheme, ..., hasSecret }, retention, redaction, rulesCount, varKeys, requestCount, createdAt, expiresAt } }`. Never exposes `manageTokenHash`, `signature.secret`, rule URLs, or variable values.

```bash
curl http://localhost:5000/api/bins/stripe-staging
```

Errors: `404 BIN_NOT_FOUND`.

## Catch incoming webhooks

`ALL /hook/:slug` and `ALL /hook/:slug/*` (any HTTP method, any content type up to `BODY_LIMIT_BYTES` = 1 MB; subject to per-IP+bin and per-IP total hook limits).

```bash
curl -X POST 'http://localhost:5000/hook/stripe-staging/webhooks?src=cli' \
  -H 'Content-Type: application/json' \
  -d '{"type":"invoice.payment_failed","id":"in_123"}'
```

Answers with the bin's configured reply (or matching rule's `respond` override, chaos failure/drop, or CORS preflight `204`). Errors: `404 BIN_NOT_FOUND`, `413 PAYLOAD_TOO_LARGE`, `429 RATE_LIMITED`, `503 TOO_MANY_HELD_CONNECTIONS` (still captured).

## Clear inbox

`DELETE /api/bins/:slug/requests` with `X-Manage-Token`. Deletes every captured request in the bin (`200 { "deleted": n }`) and pushes `event: cleared` to open live streams.

```bash
curl -X DELETE http://localhost:5000/api/bins/stripe-staging/requests -H "X-Manage-Token: $TOKEN"
```

Errors: `401 MANAGE_TOKEN_REQUIRED`, `403 INVALID_MANAGE_TOKEN`, `404 BIN_NOT_FOUND`.

## List and search requests

`GET /api/bins/:slug/requests` (public: the slug is the read secret). Newest first.

| Param            | Meaning                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `limit`          | 1–100 (default 50)                                                                                                |
| `cursor`         | `nextCursor` from the previous page (a seq)                                                                       |
| `sort`           | `desc` (default) or `asc`                                                                                         |
| `q`              | literal, case-insensitive text in the path, URL, body, note or tags (≤100 chars; regex syntax is not interpreted) |
| `method`         | `POST` or `GET,POST`                                                                                              |
| `status`         | the response sent: `404` or a class like `5xx`                                                                    |
| `since`, `until` | dates (ISO 8601) on the time received                                                                             |
| `pinned`         | `true` / `false`                                                                                                  |
| `tag`            | one tag                                                                                                           |

```bash
curl "http://localhost:5000/api/bins/my-bin/requests?method=POST&status=5xx&q=payment.failed"
```

Search is bounded: every query is scoped to one bin (at most 5000 requests), `q` is escaped to a literal, and the query has a 2s time limit (`503 SEARCH_TIMEOUT`).

## Tags, pin and note; delete one request

`PATCH /api/requests/:id` with `X-Manage-Token` (the token of the request's bin). Any of:

- `tags`: up to 10, each 1–32 of `a-z 0-9 . _ -` (lowercased, duplicates dropped)
- `pinned`: `true` keeps the request past the bin's cap and expiry; `false` restores the bin's expiry, counted from when it was received
- `note`: up to 1000 characters (searchable with `?q=`)

```bash
curl -X PATCH http://localhost:5000/api/requests/$ID -H "X-Manage-Token: $TOKEN" \
  -H 'content-type: application/json' -d '{"tags":["stripe"],"pinned":true,"note":"first failure"}'
curl -X DELETE http://localhost:5000/api/requests/$ID -H "X-Manage-Token: $TOKEN"
```

Returns `{ request }` / `{ deleted: 1, id }`. Open live streams get an `updated` or `deleted` event.

## Export (free): JSON, CSV, HAR

`GET /api/bins/:slug/export?format=json|csv|har` plus any list filter (`q`, `method`, `status`, `since`, `until`, `pinned`, `tag`, `sort`). Public like the list. Downloads as an attachment; rows are streamed, up to 10 000.

```bash
curl -OJ "http://localhost:5000/api/bins/my-bin/export?format=csv&method=POST"
```

- **CSV:** UTF-8 with BOM (opens in Excel), one row per request, headers and query as JSON. Any text cell starting with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`, so a spreadsheet shows it as text instead of running it as a formula.
- **HAR 1.2:** opens in browser dev tools and HAR viewers; the request is what the sender sent, the response has the status Hooksmith answered.

## Retention

Part of `PATCH /api/bins/:slug` (manage token): `{ "retention": { "maxRequests": 10–5000, "expiry": "1h" | "1d" | "7d" | "30d" | "never" } }`.

- **Expiry slides:** the bin expires that long after its last request (or after this change). `never` removes the expiry.
- Every stored request that is not pinned gets the new expiry, counted from when it was received.
- Lowering `maxRequests` deletes the oldest unpinned requests at once. Pinned requests never count toward the cap and never expire.
- A sweep every `CLEANUP_INTERVAL_MS` (default 10 min) removes requests whose bin no longer exists.

## Redaction (privacy at ingest)

Part of `PATCH /api/bins/:slug` (manage token): `{ "redaction": { "headers": ["authorization"], "bodyPaths": ["card.number", "items.*.cvc"] } }`.

- Matching header values and body values become `[REDACTED]` **before** the request is saved or streamed, so they never reach MongoDB, the live stream, exports, cURL or diff.
- Paths are dot-separated keys or array indexes; `*` matches every key or index at one level. Up to 20 headers and 20 paths. `__proto__`, `constructor` and `prototype` are refused.
- JSON bodies are written back compactly after masking; form bodies are rebuilt. Bodies that cannot be parsed (and binary ones) are stored as received, so paths cannot apply to them.
- The signature check runs on the original bytes first, so signed webhooks still verify.
- Applies to requests captured after the change. Send empty lists to turn it off. The UI's "Redact auth headers" preset adds `authorization`, `proxy-authorization`, `cookie`, `x-api-key`, `x-auth-token`, `api-key`.

## Rate limits and blocked addresses

Counted per client IP (`req.ip`, so `TRUST_PROXY` must be right when hosted), in memory per process:

| Scope                                                    | Default                | Env                       | Code                 |
| -------------------------------------------------------- | ---------------------- | ------------------------- | -------------------- |
| `/hook/:slug`, per IP **and bin**                        | 120 / minute           | `RATE_LIMIT_HOOK_PER_MIN` | `RATE_LIMITED`       |
| `/hook/*`, per IP total across all bins                  | 10× per-bin (1200/min) | `RATE_LIMIT_HOOK_PER_MIN` | `RATE_LIMITED`       |
| `/api/*` (not `/api/health`, live streams or preflights) | 300 / minute           | `RATE_LIMIT_API_PER_MIN`  | `RATE_LIMITED`       |
| `POST /api/bins`                                         | 20 / day               | `BIN_CREATE_PER_DAY`      | `BIN_CREATE_LIMITED` |
| `GET /api/bins/:slug/stream` (concurrent per IP)         | 10 open streams        | `MAX_STREAMS_PER_IP`      | `TOO_MANY_STREAMS`   |

A refused call gets `429` with `Retry-After` (seconds; exposed to the browser through CORS) (no `details`: that field is only ever a list of field errors). A webhook refused this way is **not stored**. Exceeding `MAX_STREAMS_PER_IP` returns `429 TOO_MANY_STREAMS` (`Retry-After: 30`); closing a stream frees its slot immediately. `0` turns any limit off.

Addresses in `BLOCKED_IPS` get `403 BLOCKED_IP` on every route, before any body is read.

```bash
for i in $(seq 1 125); do curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:5000/hook/my-bin; done | sort | uniq -c
#  120 200
#    5 429
```

## Delete a bin

`DELETE /api/bins/:slug` with `X-Manage-Token`. Irreversible: removes the bin, every captured request and every queued or finished job. Works on an expired bin too.

```bash
curl -X DELETE http://localhost:5000/api/bins/my-bin -H "X-Manage-Token: $TOKEN"
# {"deleted":{"requests":42,"jobs":3}}
```

- Open live streams receive `event: bin-deleted` (`{"slug":"my-bin"}`) and are then closed.
- Afterwards `/hook/my-bin` and `GET /api/bins/my-bin` answer `404 BIN_NOT_FOUND`.
- `401 MANAGE_TOKEN_REQUIRED`, `403 INVALID_MANAGE_TOKEN`, `404 BIN_NOT_FOUND`.

## Check a manage token (share links)

`GET /api/bins/:slug/manage` with `X-Manage-Token`. Used by the UI before it saves a token from an edit link (`/b/<slug>#manage=<token>`). The fragment is never sent to a server; the UI sends the token only in this header.

```bash
curl -i http://localhost:5000/api/bins/my-bin/manage -H "X-Manage-Token: $TOKEN"
```

- `204` (no body, `Cache-Control: no-store`): the token is valid for this bin.
- `401 MANAGE_TOKEN_REQUIRED`, `403 INVALID_MANAGE_TOKEN`, `404 BIN_NOT_FOUND`.

## Configure the response

`PATCH /api/bins/:slug`. Requires the `X-Manage-Token` header (returned once when the bin was created).

Body (partial; send only what changes, unknown keys are rejected, at least one field required):

| Field                    | Rule                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                   | string, up to 100 chars                                                                                                                                                      |
| `response.status`        | integer 200–599                                                                                                                                                              |
| `response.contentType`   | `type/subtype` with optional `; key=value` params, up to 100 chars, no line breaks                                                                                           |
| `response.body`          | string, up to 100KB (may be empty)                                                                                                                                           |
| `response.headers`       | up to 20 `{ key, value }`; names are HTTP tokens, values have no line breaks; `content-type`, `content-length`, `content-security-policy` and hop-by-hop headers are refused |
| `response.cors`          | boolean (default `true`): adds `Access-Control-Allow-Origin: *` and answers preflights                                                                                       |
| `response.templating`    | boolean (default `false`): fill `{{ }}` placeholders in the body, see below                                                                                                  |
| `response.delayMs`       | integer 0–30000: wait this long before answering                                                                                                                             |
| `response.jitterPct`     | integer 0–50: vary each delay by ± this percentage                                                                                                                           |
| `response.listenSeconds` | integer 0–30 (default `0`): hold incoming requests open so you can answer manually from the inspector                                                                        |
| `chaos.failFirstN`       | integer 0–50: fail the first N hits **after this save**                                                                                                                      |
| `chaos.failRatePct`      | integer 0–100: after the first N, each hit fails with this chance                                                                                                            |
| `chaos.failStatus`       | integer 400–599 (default 503)                                                                                                                                                |
| `chaos.dropConnection`   | boolean: failing hits get a reset connection instead of `failStatus`                                                                                                         |
| `signature.*`            | signature checks on incoming hits, see [Signature verification](#signature-verification)                                                                                     |

Fields not sent keep their current values. Saving any `chaos` field restarts the chaos hit count (`chaos.hits` in the bin), so "fail the first N" always counts from the save.

What `/hook/:slug` then does, in order:

1. A CORS preflight (`OPTIONS` with `Origin` and `Access-Control-Request-Method`) gets `204` at once when `cors` is on. It is captured, and chaos and delay do not apply. A plain `OPTIONS` gets the normal response.
2. Chaos decides whether this hit fails. A failure answers `failStatus` with `{"ok":false,"chaos":"failFirstN"|"failRate"}`, or drops the connection.
3. With a delay, the request is stored at once and the answer waits. At most `MAX_HELD_CONNECTIONS_PER_BIN` (default 20) delayed answers per bin and `MAX_HELD_CONNECTIONS` (200) overall are held; beyond that the hit is still captured and gets `503` with `Retry-After: 5` and `{"error":{"code":"TOO_MANY_HELD_CONNECTIONS"}}`.
4. The configured status, headers, content type and body are sent. Every response also carries `Content-Security-Policy: sandbox`, so an HTML body cannot run script on this server's origin. With `templating` on, the body is rendered first from the stored request (chaos failure bodies are never templated).

Templates: `{{request.body.a.b}}` (parsed JSON or form body, raw text otherwise, empty for binary bodies; array items by index, e.g. `items.0`), `{{request.headers.x-name}}` (lowercase), `{{request.query.x}}`, `{{request.method}}`, `{{request.path}}`, `{{hit}}` (the request's seq), `{{uuid}}`, `{{now}}` (ISO time), `{{timestamp}}` (epoch ms), `{{random.int}}` (0–999999) or `{{random.int 1 100}}`. Objects are inserted as JSON. A missing value, an unknown tag, or a `__proto__`/`constructor`/`prototype` key renders as empty; an unclosed `{{` stays as text. Nothing is ever executed. Output is capped at 100KB.

Each captured request records `responseStatus` (`null` when dropped), `responseLatencyMs` (the delay applied), `chaosTriggered` and `chaosReason` (`failFirstN`, `failRate`, `drop` or `null`).

```bash
curl -X PATCH http://localhost:5000/api/bins/my-bin \
  -H 'Content-Type: application/json' -H "X-Manage-Token: $TOKEN" \
  -d '{"response":{"status":500,"contentType":"text/plain","body":"down for testing"}}'

# Fail the next 2 requests with 503, then answer normally, after ~1s (±20%)
curl -X PATCH http://localhost:5000/api/bins/my-bin \
  -H 'Content-Type: application/json' -H "X-Manage-Token: $TOKEN" \
  -d '{"chaos":{"failFirstN":2,"failStatus":503},"response":{"delayMs":1000,"jitterPct":20}}'
```

`200 { "bin": { "slug", "name", "response": { "status", "contentType", "body", ... }, "hookUrl", ... } }`
Errors: `400 VALIDATION_ERROR` (`details[].path` names the field, e.g. `response.status`), `401 MANAGE_TOKEN_REQUIRED`, `403 INVALID_MANAGE_TOKEN`, `404 BIN_NOT_FOUND` (unknown or expired).

## Send a test webhook

`POST /api/bins/:slug/test-webhook`. No manage token needed (anyone with the slug can already post to the bin).

Body: `{ "preset": "stripe" | "github" | "razorpay" }` (default `stripe`; unknown keys are rejected).

The server builds a sample in the provider's shape and captures it into the bin through the normal capture path. It makes no HTTP call. Each sample carries a random event id, an `x-hooksmith-test: true` header, and a signature in the provider's scheme made with the demo secret `whsec_hooksmith_demo`.

```bash
curl -X POST http://localhost:5000/api/bins/my-bin/test-webhook \
  -H 'Content-Type: application/json' -d '{"preset":"github"}'
```

`201 { "request": { "id", "seq", "method": "POST", "path": "/github", "headers", "rawBody", "parsedBody", ... } }`
Errors: `400 VALIDATION_ERROR` (unknown preset), `404 BIN_NOT_FOUND`.

## Live stream (Server-Sent Events)

`GET /api/bins/:slug/stream`. No manage token (like the request list, the slug is the read secret).

Responds `200` with `Content-Type: text/event-stream` and stays open. Unknown or expired bin: `404 BIN_NOT_FOUND` as JSON, before any stream starts.

| Event     | `id`  | `data`                                                   | When                                         |
| --------- | ----- | -------------------------------------------------------- | -------------------------------------------- |
| `request` | `seq` | the request, same shape as an item of `GET .../requests` | a request is captured (hook or test webhook) |
| `cleared` | none  | `{ "deleted": n }`                                       | the inbox was cleared                        |
| `: ping`  | none  | (comment line)                                           | every `SSE_HEARTBEAT_MS` (25s)               |

The stream starts with `retry: 3000` (reconnect delay for `EventSource`).

Resume: send the last seq you saw as the `Last-Event-ID` header (browsers do this on reconnect) or, for the first connect, as `?lastEventId=` (the header wins). The server replays stored requests oldest first, **starting 10 seqs before that id**, so a request saved out of order is not lost; drop ids you already have. Without an id, only new events are sent.

```bash
curl -N http://localhost:5000/api/bins/my-bin/stream
curl -N -H 'Last-Event-ID: 41' http://localhost:5000/api/bins/my-bin/stream
```

```
id: 42
event: request
data: {"id":"...","seq":42,"method":"POST","path":"/orders",...}
```

## Replay a captured request

`POST /api/requests/:id/replay`. **Requires `X-Manage-Token`** of the bin the request belongs to: replay makes the server send HTTP to a URL the caller picks, so without the token anyone who knows a slug could use it as a proxy.

Body (unknown keys are rejected):

| Field             | Type              | Notes                                                                     |
| ----------------- | ----------------- | ------------------------------------------------------------------------- |
| `targetUrl`       | string, required  | `http://` or `https://`, at most 2048 characters                          |
| `overrideHeaders` | `{ name: value }` | replaces captured headers with the same name (any case); at most 50       |
| `overrideBody`    | string            | sent instead of the captured body (a GET or HEAD is always sent bodiless) |

The captured method, headers and raw body are re-sent through `safeFetch`:

- Hop-by-hop headers (`host`, `content-length`, `connection`, `transfer-encoding`, …) and `expect` are never sent.
- Timeout: 10s for the whole exchange.
- Up to 3 redirects. Every hop is checked by the SSRF guard. A 303, or a 301/302 after a POST, becomes a GET. `Authorization` and `Cookie` are dropped when a redirect goes to another origin.
- Only the first 2 KB of the answer is read.
- When `ALLOW_PRIVATE_TARGETS=false` (the default with `NODE_ENV=production`), the request is refused if any address the host resolves to is loopback, private, link-local (including `169.254.169.254`), CGNAT, multicast or reserved, in IPv4 or IPv6, including IPv4-mapped IPv6.

```bash
curl -X POST http://localhost:5000/api/requests/66a1f0c2e4b0a1b2c3d4e5f6/replay \
  -H 'Content-Type: application/json' -H 'X-Manage-Token: <token>' \
  -d '{"targetUrl":"http://localhost:3000/webhook","overrideHeaders":{"X-Debug":"1"}}'
```

`200 { "status": 201, "latencyMs": 14, "headers": { ... }, "bodySnippet": "ok", "error": null }`

A replay that got no answer is still `200`, with `status: null` and `error: { code, message }`:

| `error.code`                                 | Meaning                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| `ECONNREFUSED`                               | nothing listening at the target                             |
| `TIMEOUT`                                    | no complete answer within 10s                               |
| `ENOTFOUND`                                  | host name does not resolve                                  |
| `BLOCKED_TARGET`                             | refused by the SSRF guard (scheme, credentials, private IP) |
| `BLOCKED_PORT`                               | a port fetch never connects to (1, 22, 25, 6000, …)         |
| `TOO_MANY_REDIRECTS`                         | more than 3 redirects                                       |
| `INVALID_URL`                                | the target or a redirect `Location` is not a valid URL      |
| `ECONNRESET`, `EHOSTUNREACH`, `FETCH_FAILED` | other network failures                                      |

Each replay is appended to the request's `replayHistory` (`{ targetUrl, status, latencyMs, error (code), responseSnippet, replayedAt }`, newest 50 kept), which the request list returns.

Errors: `400 VALIDATION_ERROR` (bad id, URL, header or body), `401 MANAGE_TOKEN_REQUIRED`, `403 INVALID_MANAGE_TOKEN`, `404 REQUEST_NOT_FOUND`.

## Copy as cURL

`GET /api/requests/:id/curl?bin=<slug>`. No manage token, like the request list, but `bin` is required and must be the request's bin (`404 REQUEST_NOT_FOUND` otherwise). Request ids are MongoDB ObjectIds, which can be guessed from a neighbouring id, so an id alone is not enough to read a request.

```bash
curl 'http://localhost:5000/api/requests/66a1f0c2e4b0a1b2c3d4e5f6/curl?bin=my-bin'
```

`200 { "curl": "curl 'http://localhost:5000/hook/my-bin/orders?x=1' \\\n  -H 'content-type: application/json' \\\n  --data-binary '{\"id\":1}'" }`

- Every value is single-quoted (`'` written as `'\''`), so `$`, backticks, `!`, `\` and newlines reach curl unchanged.
- `-X` only when needed (not for GET without a body or POST with one); HEAD uses `--head`.
- Hop-by-hop, `host`, `content-length`, `expect` and proxy headers (`x-forwarded-*`, `cf-*`, `x-real-ip`, Render's) are left out.
- Binary bodies: `printf '%s' '<base64>' | base64 -d | curl ... --data-binary @-`.

## Compare two requests

`GET /api/requests/diff?bin=<slug>&a=<id>&b=<id>`. No manage token; both requests must belong to `bin`.

```bash
curl 'http://localhost:5000/api/requests/diff?bin=my-bin&a=66a1...e5f6&b=66a1...e5f7'
```

```json
{
  "changed": [{ "path": "data.object.amount", "from": 999, "to": 1099 }],
  "added": [{ "path": "data.object.coupon", "value": "SAVE10" }],
  "removed": [],
  "unchanged": [{ "path": "data.object.id", "value": "pi_1" }],
  "headerDiff": { "added": [], "removed": [], "changed": [], "unchanged": [] }
}
```

Paths are dot paths with array indices as segments (`items.0.sku`); the root is `''`. The body side is `parsedBody`, or `rawBody` when it could not be parsed. Arrays are compared by index; a type change (`null` vs `{}`, `"1"` vs `1`) is one `changed` entry. Past 64 levels a subtree is compared as one value.

## Signature verification

Settings live on the bin and are set with `PATCH /api/bins/:slug` (manage token):

| Field                | Rule                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------- |
| `signature.enabled`  | boolean: check every incoming hit                                                       |
| `signature.secret`   | string up to 256 chars; `''` removes it. **Never returned**: the bin shows `hasSecret`. |
| `signature.scheme`   | `auto` (default), `github`, `stripe`, `generic`                                         |
| `signature.header`   | header that carries the signature (generic), lowercased                                 |
| `signature.algo`     | `sha256` (default), `sha1`, `sha512` (generic)                                          |
| `signature.encoding` | `hex` (default), `base64` (generic)                                                     |
| `signature.prefix`   | text before the digest, e.g. `sha256=` (generic), up to 50 chars                        |

| Scheme    | Checks                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `github`  | `X-Hub-Signature-256: sha256=<hex HMAC-SHA256(body)>`                                                                  |
| `stripe`  | `Stripe-Signature: t=<unix>,v1=<hex HMAC-SHA256("<t>.<body>")>`; any `v1` may match; `t` within 300s of now            |
| `generic` | `<header>: <prefix><hex or base64 HMAC-<algo>(body)>`                                                                  |
| `auto`    | Stripe or GitHub by header, else Razorpay's `X-Razorpay-Signature` (hex SHA-256), else `generic` with the bin's header |

With checks on, each captured request gets `signature: { checked, valid, reason, scheme }`, computed on the exact bytes received. `reason` is `null` when valid, else `no_secret`, `missing_header`, `malformed_header`, `mismatch`, `stale_timestamp` or `error`. The catcher's answer never depends on the result. Comparison is constant-time (`crypto.timingSafeEqual`, after a length check). The test webhooks are signed with `whsec_hooksmith_demo`.

`POST /api/requests/:id/verify-signature`. **Requires `X-Manage-Token`** (it lets the caller test secrets against a stored request). Body: any of `secret` (non-empty), `scheme`, `header`, `algo`, `encoding`, `prefix`; missing fields use the bin's saved settings. Nothing is stored.

```bash
curl -X POST http://localhost:5000/api/requests/66a1f0c2e4b0a1b2c3d4e5f6/verify-signature \
  -H 'Content-Type: application/json' -H 'X-Manage-Token: <token>' \
  -d '{"secret":"whsec_hooksmith_demo"}'
```

`200 { "checked": true, "valid": true, "reason": null, "scheme": "github" }`

## Automation rules, jobs and variables (M11)

Every endpoint here needs `X-Manage-Token`, except the template list. Rule targets and variable values are never returned by the public `GET /api/bins/:slug`; it only shows `rulesCount` and variable names.

### Rules

- `GET /api/bins/:slug/rules` → `{ rules }`
- `POST /api/bins/:slug/rules` → `201 { rule }` (at most 10 per bin, `400 RULE_LIMIT_REACHED`)
- `PATCH /api/bins/:slug/rules/:ruleId` → `{ rule }`. Any subset of the fields below; `queue` merges.
- `DELETE /api/bins/:slug/rules/:ruleId` → `{ deleted: 1, id, cancelledJobs }`. Jobs of the rule that have not started are cancelled; running ones finish.

```json
{
  "name": "Stripe failed payment → Discord",
  "enabled": true,
  "match": "all",
  "conditions": [{ "path": "body.type", "op": "eq", "value": "payment_intent.payment_failed" }],
  "actions": [
    {
      "type": "notify",
      "provider": "discord",
      "webhookUrl": "{{vars.discord_webhook}}",
      "message": "Payment failed: {{request.body.data.object.id}}"
    }
  ],
  "queue": { "concurrency": 1, "ratePerMin": 60, "maxRetries": 3 }
}
```

- **Conditions** (1–20): `path` is `method`, `path`, `headers.<name>` (case-insensitive), `query.<key>` or `body.<dotted.path>` (array indexes as numbers). `op` is one of `eq neq contains startsWith exists gt lt in`. No regex and no code: `gt`/`lt` compare numbers, `in` takes an array or `"a, b, c"`, `exists` takes no value (or `false` for "missing").
- **Actions** (1–10):
  - `respond` `{status, contentType, body, headers:[{key,value}]}`: the first matching rule's reply replaces the bin's response, rendered as a template. A chaos failure still wins.
  - `forward` `{targetUrl}`: re-sends the original method, headers and body.
  - `http_request` `{method, url, headers, body}`: all templated.
  - `notify` `{provider: slack|discord|generic, webhookUrl, message}`.
- Async actions (`forward`, `http_request`, `notify`) run as durable jobs, always through `safeFetch` (SSRF guard, 10s timeout).
- **URL templates & loop protection:** templated URLs in `http_request` and `notify` must keep a fixed host (no `{{...}}` in the authority before `/`, `?`, or `#`; `{{vars.name}}` is allowed only at the start followed by `/`, `?`, `#`, or end of string), and request values are URL-encoded. Rules refuse `/hook/...` targets on `PUBLIC_BASE_URL`, and every outbound rule action sends `x-hooksmith-hops` (`+1` per hop); async rule actions stop once a request reaches `MAX_RULE_HOPS` (`3`) hops (an unreadable hop header counts as `3`).
- Rules run for every stored request: real hits, test webhooks, and hits answered `503` because no held-connection slot was free.

### Re-run on past requests

`POST /api/bins/:slug/rules/:ruleId/rerun` `{ "all": true }` or `{ "requestIds": ["…"] }` (at most 200) → `{ rerunKey, scanned, matched, enqueued }`. The rule is evaluated even when disabled. Each call gets a new `rerunKey`, so a re-run is never mistaken for a duplicate.

### Jobs

- `GET /api/bins/:slug/jobs?status=pending|running|done|dead&limit=50` → `{ jobs }`, newest first.
- `POST /api/jobs/:id/retry` → `{ job }` for a `dead` job (fresh retry budget), else `409 JOB_NOT_RETRYABLE`.
- Lifecycle: `pending → running → done`, or back to `pending` with exponential backoff and jitter after a failure, and `dead` after `maxRetries` retries. A job whose request was deleted goes straight to `dead`. Finished jobs are kept 7 days.
- The live stream sends `event: job` with the job on every change, and `event: updated` when a request gains an action result (`actionResults`).

### Variables

- `GET /api/bins/:slug/vars` → `{ vars: [{ key, masked: "••••" }] }`. Values are write-only.
- `PATCH /api/bins/:slug/vars` `{ "set": { "discord_webhook": "https://…" }, "unset": ["old"] }` → `{ vars }`. Names: `[A-Za-z_][A-Za-z0-9_]{0,39}`, values up to 2000 characters, at most 20 per bin.
- Use them in templates and action fields as `{{vars.name}}`.

### Templates

`GET /api/rule-templates` → `{ templates: [{ id, title, rule }] }`. These are built-in starter rules (Stripe failed payment → Discord, GitHub push → forward, high amount → 402, error payload → Slack) that the UI uses to pre-fill the rule form.

## Hold & Respond (M15)

When `response.listenSeconds` is set between `1` and `30` on a bin, incoming hits to `/hook/:slug` (other than CORS preflights and chaos failures) are saved immediately with `pending: true` and `pendingUntil`, and emit `event: pending` over SSE while keeping the HTTP socket open under `heldConnections`.

- `POST /api/requests/:id/respond`. **Requires `X-Manage-Token`**. Sends `{ status, contentType, body, headers }` to the waiting caller and clears `pending`, emitting `event: updated` on the bin's live stream.
  - Defaults match bin response validation (`status` 200–599, `contentType` `type/subtype`, `body` up to 100KB, `headers` up to 20 items).
  - Returns `{ request, responded: true }` on first resolution, or `409` if already resolved or timed out.
- If the timer expires before a manual reply arrives, Hooksmith answers with the configured bin or matching rule response, sets `pending: false`, and emits `event: updated`.

## Endpoint monitors (M16)

All monitor routes require `X-Manage-Token` so probe targets and alert webhooks remain private (up to 10 monitors per bin). Probing runs through `safeFetch` (SSRF guard) and forbids targeting a Hooksmith `/hook/...` URL on `PUBLIC_BASE_URL`.

- `GET /api/bins/:slug/monitors` → `{ monitors }`
- `POST /api/bins/:slug/monitors` → `201 { monitor }`
- `PATCH /api/bins/:slug/monitors/:monitorId` → `{ monitor }`
- `DELETE /api/bins/:slug/monitors/:monitorId` → `{ deleted: 1, id }`
- `POST /api/bins/:slug/monitors/:monitorId/check-now` → `{ monitor }` (runs an immediate probe and records the result)

Monitor fields: `name` (1–80 chars), `url` (`http://` or `https://`), `method` (`GET | HEAD | POST`, default `GET`), `intervalSeconds` (`30–86400`, default `60`), `timeoutMs` (`1000–15000`, default `5000`), `expectedStatus` (`100–599` or `null`, meaning 2xx), `keyword` (optional body substring up to 200 chars), `enabled` (`true`), and optional `notify` (`{ enabled, provider: slack|discord|generic, webhookUrl }`). Alert notifications fire only on `up ↔ down` state transitions, and the live SSE stream emits `event: monitor` on updates. History keeps the 30 most recent checks.
