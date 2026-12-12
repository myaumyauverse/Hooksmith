# Known Limitations

> Why this file exists: honest list of what Hooksmith does not do, and why.

- SSE pub/sub is in-memory, so single-instance only: a request captured by one server process is only pushed to streams open on that process (scale path: Redis pub/sub or Mongo change streams).
- Live streams have no connection cap yet; each open stream holds one socket and one heartbeat timer. Planned with cross-cutting hardening (rate limits).
- A reconnecting stream re-sends the last 10 requests before `Last-Event-ID` on purpose (see PROBLEMS_SOLVED.md); clients must drop ids they already have.
- After falling back to polling (stream never opened, or closed by the browser), the inbox stays on polling until the page is reloaded.
- Bin ownership is bearer-token based; losing the manage token loses edit rights (by design, no accounts).
- Free-text search is bounded/approximate for very large inboxes.
- Replay to private networks is disabled in production mode by SSRF policy.
- DNS rebinding: `safeFetch` checks the addresses a hostname resolves to, then `fetch` resolves it again to connect. A DNS server that answers with a public address the first time and a private one the second can get past the guard. Fix path: connect to the checked IP directly (a custom undici dispatcher with a pinned `lookup`); to be reviewed in Code0 Task 4 (M13).
- Outbound requests cannot use ports on the fetch spec's "bad ports" list (1, 22, 25, 6000 and others); they fail with `BLOCKED_PORT`.
- Multipart bodies are stored raw, not parsed per-part.
- No accounts, SSO, custom-domain management, email hooks or DNS hooks (out of scope).
- The held-connection caps (`MAX_HELD_CONNECTIONS`, `MAX_HELD_CONNECTIONS_PER_BIN`) are counted in memory per server process. With several instances behind a load balancer, each enforces its own caps (scale path: a shared counter in Redis).
- A delayed response still in progress when the server shuts down is cut off once the forced-exit timer fires; the request itself is already stored.
- Test webhooks and CORS preflights do not count toward "fail the first N"; chaos applies only to real hits on `/hook/:slug`.
