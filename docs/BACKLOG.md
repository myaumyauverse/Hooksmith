# Backlog

> Why this file exists: ideas and features that are not being built right now. Nothing here goes into code until it is pulled into a milestone.

## Deferred by owner (stretch)

Nothing deferred: M11 (automation), M12 (CLI), M15 (Hold & Respond) and M16 (monitors) all shipped; see PROGRESS.md and CHANGELOG.md.

## Hardening

- Exactly-once rule actions are not possible with external targets; send an `Idempotency-Key` header (job id) on `forward`/`http_request` so targets can de-duplicate the rare repeat after lock recovery.
- The `failed` job status is in the schema (spec §4) but never set: failures go back to `pending` or to `dead`. Drop it or use it for "failed, retry scheduled" in the UI.

- Cap open live streams per bin and overall (like `MAX_HELD_CONNECTIONS`), answering `503` + `Retry-After`.
- While on the polling fallback, try the live stream again now and then instead of only after a reload.

## Ideas (PROJECT_SPEC.md §6.4)

- Clone a bin: `POST /api/bins/:slug/clone` copying response, chaos, rules, vars and retention into a new bin (in the spec's API list, never built)
- Email hook via `smtp-server`
- Request schema inference
- JSONPath assertions with alerts
- Bulk replay
- Password-protected bins
- Playwright E2E
- HAR import
- Contract snapshot testing
- Sandboxed JS actions (isolated-vm)
- Redis pub/sub for multi-instance SSE and queue

## From manual testing

- **(Done in M10.5 as share links: `ShareModal` + `#manage=` import.)** ~~**Show and import the manage token:** a "Show manage token" (copy) action for the browser that owns a bin, and an "Import manage token" field on the bin page or Landing that checks the token against the server and saves it to `hooksmith.bins`. Lets the owner manage a bin from a second browser or recover after clearing site data. Today the token lives only in the creating browser's localStorage (see the Forget-warning entry in `docs/BUGS.md`). Needs a cheap token check (e.g. `HEAD`/`GET` with `X-Manage-Token`) so a wrong token is rejected before it is saved.~~
- **Subdomain hook URLs** (`<slug>.hooks.example`): needs wildcard DNS and a wildcard TLS certificate; path-based URLs cover the same use.
- **Revocable edit links / token rotation:** an edit link cannot be revoked today; rotating the manage token (new token, old hash replaced) would invalidate links already shared.

## From code review

- **Working HTML pages from bins:** every hook response is sent with `Content-Security-Policy: sandbox` (see `docs/BUGS.md`), so an HTML reply opened in a browser cannot run JavaScript or submit forms. To allow that safely, serve `/hook/*` from a separate domain (e.g. `hooks.example.com`) so a bin's page never shares an origin with the app, then drop the sandbox for that domain only.
- **Dotted keys in diff paths (accepted for M9):** `diffService` joins path segments with `.`, so `{"a.b": 1}` and `{"a": {"b": 1}}` both report the path `a.b`. Accepted as a display ambiguity; the diff values themselves are correct. A fix would be to escape dots in keys (e.g. `a\.b`) or to return paths as segment arrays (`["a.b"]` vs `["a", "b"]`) and let the UI join them.
- **Content-Security-Policy for the hosted frontend:** `vercel.json` sets basic security headers but no CSP yet, because `connect-src` must name the API origin, which differs per deployment. Generate the header at build time from `VITE_API_BASE_URL`.
