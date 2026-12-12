# Known Limitations

> Why this file exists: honest list of what Hooksmith does not do, and why.

- SSE pub/sub is in-memory, so single-instance only (scale path: Redis pub/sub or Mongo change streams).
- Bin ownership is bearer-token based; losing the manage token loses edit rights (by design, no accounts).
- Free-text search is bounded/approximate for very large inboxes.
- Replay to private networks is disabled in production mode by SSRF policy.
- Multipart bodies are stored raw, not parsed per-part.
- No accounts, SSO, custom-domain management, email hooks or DNS hooks (out of scope).
- The held-connection caps (`MAX_HELD_CONNECTIONS`, `MAX_HELD_CONNECTIONS_PER_BIN`) are counted in memory per server process. With several instances behind a load balancer, each enforces its own caps (scale path: a shared counter in Redis).
- A delayed response still in progress when the server shuts down is cut off once the forced-exit timer fires; the request itself is already stored.
- Test webhooks and CORS preflights do not count toward "fail the first N"; chaos applies only to real hits on `/hook/:slug`.
