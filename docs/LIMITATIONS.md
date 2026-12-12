# Known Limitations

> Why this file exists: honest list of what Hooksmith does not do, and why.

- SSE pub/sub is in-memory, so single-instance only: a request captured by one server process is only pushed to streams open on that process (scale path: Redis pub/sub or Mongo change streams).
- Live streams are capped per IP (`MAX_STREAMS_PER_IP`, default 10, `429 TOO_MANY_STREAMS`), counted in memory per process.
- A reconnecting stream re-sends the last 10 requests before `Last-Event-ID` on purpose (see PROBLEMS_SOLVED.md); clients must drop ids they already have.
- After falling back to polling (stream never opened, or closed by the browser), the inbox stays on polling until the page is reloaded.
- A random slug is 8 hex characters (about 4.3 billion values) and is the only read secret for a bin. The API rate limit (300/min per IP) slows guessing but does not make it impossible across many IPs, so a slug should not be treated as strong protection for sensitive payloads.
- Bin ownership is bearer-token based; losing the manage token loses edit rights (by design, no accounts).
- Free-text search is bounded/approximate for very large inboxes.
- Replay to private networks is disabled in production mode by SSRF policy.
- DNS rebinding: `safeFetch` checks the addresses a hostname resolves to, then `fetch` resolves it again to connect. A DNS server that answers with a public address the first time and a private one the second can get past the guard. Fix path: connect to the checked IP directly (a custom undici dispatcher with a pinned `lookup`); to be reviewed in Code0 Task 4 (M13).
- Outbound requests cannot use ports on the fetch spec's "bad ports" list (1, 22, 25, 6000 and others); they fail with `BLOCKED_PORT`.
- Multipart bodies are stored raw, not parsed per-part.
- Signature secrets are stored in plain text in MongoDB (HMAC needs the secret itself, so it cannot be hashed like the manage token). The API never returns them. Encrypting them at rest with a server key is a possible hardening.
- `verify-signature` (on demand) uses the stored body. A text body with bytes that are not valid UTF-8 is stored lossily, so it can report `mismatch` where the check on arrival (which uses the received bytes) said valid.
- The diff lists every unchanged leaf as well as the changes, so comparing two large bodies (e.g. 1MB arrays) returns a large response. The UI shows at most 2000 entries, changes first.
- Diff paths join keys with `.`, so a key that contains a dot looks like nesting (see BACKLOG.md).
- No accounts, SSO, custom-domain management, email hooks or DNS hooks (out of scope).
- The held-connection caps (`MAX_HELD_CONNECTIONS`, `MAX_HELD_CONNECTIONS_PER_BIN`) are counted in memory per server process. With several instances behind a load balancer, each enforces its own caps (scale path: a shared counter in Redis).
- A delayed response still in progress when the server shuts down is cut off once the forced-exit timer fires; the request itself is already stored.
- Test webhooks and CORS preflights do not count toward "fail the first N"; chaos applies only to real hits on `/hook/:slug`.

## Hosted demo (Render free + Vercel + Atlas free)

- Render's free tier sleeps after ~15 minutes without traffic. The first request after that waits ~30–60s while it wakes, so a webhook sender with a short timeout may give up and retry.
- Single instance only: the live stream hub and held-connection caps live in one process's memory (see above). Scaling out needs Redis pub/sub and a shared counter.
- Only the production Vercel URL is in `CORS_ORIGIN`; Vercel preview deployments cannot call the API.
- Atlas allows connections from any IP (`0.0.0.0/0`) because Render's free tier has no fixed outbound IP; access relies on the dedicated database user's strong password.
- Hosted replay cannot reach `localhost` or private networks (`ALLOW_PRIVATE_TARGETS=false`). Forwarding to your own machine is the job of the CLI (`hooksmith listen <slug> --forward :3000`, see `cli/README.md`), or of "Forward from this browser" while the tab is open.
- Automation: at most 10 rules and 20 variables per bin; a re-run covers at most the 200 newest matching requests. Async actions run at least once: a worker that dies mid-request can cause one repeat after its lock is recovered (60s), so targets should be idempotent.
- The job queue and the live stream run in one backend process (in-memory event hub and rate buckets). Several instances would need Redis or similar (see BACKLOG).
- Finished jobs are kept 7 days; a job's history is lost after that, though the request keeps its `actionResults` (last 50).
- Rate limits are counted in memory per process and per client IP: several backend instances would each allow the full limit, a restart resets the counts, clients behind a shared NAT share one budget, and an IPv6 client rotating addresses within a `/64` allocation can spread traffic across keys. `BLOCKED_IPS` takes exact addresses only (no CIDR ranges) and needs a restart to change.
- A `429` from the catcher's rate limit carries no bin CORS headers, so a browser caller sees it as a network error.
