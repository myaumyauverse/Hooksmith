# Changelog

All notable changes to Hooksmith are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Hold & Respond (M15):** configurable `response.listenSeconds` (`0–30s`) holds incoming webhooks open so callers can be answered live via `POST /api/requests/:id/respond` (with atomic `409` race guard, countdown UI, presets, and automatic fallback reply on expiry).
- **Endpoint monitors & scheduler (M16):** per-bin uptime checks via `safeFetch` with configurable intervals/timeouts/status/keyword matching, transition-only Slack/Discord/generic alerts, atomic `lockedAt` scheduling, `check-now`, SSE `monitor` events, and monitors management UI.

- **Response simulation & chaos (M4–M5, M7):** custom status/headers/content-type/body, automatic CORS preflights, jittered delays with held-connection caps (`503` + `Retry-After`), `failFirstN`/`failRatePct`/`dropConnection` chaos testing, and safe `{{ }}` response templating with live preview.
- **Live SSE inbox (M6):** real-time `EventSource` updates with `Last-Event-ID` resume, 10-event overlap safety, heartbeats, and automatic polling fallback.
- **SSRF-guarded replay (M8):** one-click replay with header/body overrides, history (50 kept), `safeFetch` manual redirect validation, and DNS IP pinning against TOCTOU rebinding (Code0 Task 4).
- **Diff, cURL & HMAC signatures (M9):** recursive JSON/header diff (`diffService`, Code0 Task 2) with depth guard and tree modal, shell-safe cURL generation + binary `base64 -d`, and GitHub/Stripe/Razorpay/generic HMAC verification (`crypto.timingSafeEqual`).
- **Playground UX & share links (M10.5–M10.6):** view/edit share links (`GET /api/bins/:slug/manage`), collapsible bins sidebar, dark mode theme, copy menu, unread tracking, and browser-based localhost forwarding.
- **Search, export, retention & privacy (M10):** scoped server filtering, tags/pins/notes/single-delete, free streamed JSON/CSV/HAR exports with formula-injection protection, configurable `maxRequests` (10–5000) & sliding TTL expiry (`1h`–`30d`|`never`), and ingest-time redaction.
- **Automation rules & durable queue (M11):** declarative rule matching (no regex/eval), conditional `respond` overrides, Mongo-backed job queue with atomic lock claiming, concurrency & per-rule rate limits, exponential backoff, dead-letter + manual retry, Slack/Discord/HTTP/forward actions, loop protection (`x-hooksmith-hops`), rule re-run, write-only `{{vars.*}}`, and starter templates.
- **Localhost CLI (M12):** zero-dependency `@hooksmith/cli` (`hooksmith listen <slug> --forward <target>`) over SSE with `Last-Event-ID` resume and hop-by-hop header stripping.
- **Hardening, CI & Docker (M13):** ownership matrix tests, fixed-window rate limiters (catcher, API, daily bin creation), `BLOCKED_IPS`, `DELETE /api/bins/:slug`, error boundary & accessible dialog focus handling, GitHub Actions CI + 80% coverage gate, Docker Compose stack (`mongo:7`, `backend`, `frontend` nginx proxy), and `npm run seed`.
- **Docs & OpenAPI (M14):** OpenAPI 3.0.3 spec (`docs/openapi.yaml`), Swagger UI at `/api/docs`, Mermaid sequence diagrams in `docs/ARCHITECTURE.md`, and repo health docs.

### Changed

- **Landing & workspace UX:** one-page landing (hero UI preview, app preview, feature sections, forwarding diagram, FAQ); decluttered workspace top bar, newest request auto-opens on desktop, request details and pin/tags/note/delete moved into the inspector's Overview tab, refreshed guided tour, README demo GIF and screenshots.

### Fixed

- Pinned validated DNS lookup results in `safeFetch` against TOCTOU DNS rebinding (`6755b80`).
- Enforced `ownedBy(job)` lock check in `releaseDeferredJob` and completion paths (`6755b80`, `21ef14e`).
- Enforced fixed-host URL templates, bounded hook rate-limiter keys, per-IP concurrent SSE stream limits (`MAX_STREAMS_PER_IP`), and cross-rule hop loop prevention (`6c477ff`).
- Kept API error `details` strictly as an array so `429` responses never break frontend form handling (`5792544`).

## [0.1.1] - 2026-12-12

### Fixed

- Retried initial workspace fetch automatically on transient server errors with plain-language connection banners and quieter HTTP logging.

## [0.1.0] - 2026-12-12

### Added

- Initial MVP workspace: instant webhook bins with optional aliases and manage tokens, raw capture up to 1 MB with atomic per-bin sequence numbers, inspector UI, response config modal, and signed Stripe/GitHub/Razorpay test webhook generator.
