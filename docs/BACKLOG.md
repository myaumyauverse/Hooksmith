# Backlog

> Why this file exists: ideas and features that are not being built right now. Nothing here goes into code until it is pulled into a milestone.

## Deferred by owner (core version first: M0–M10)

- **M11 Automation engine:** rules (conditions → actions), `respond` action, durable Mongo job queue with retry/backoff, rate limit, dead-letter, re-run on past requests, global variables, rule templates.
- **M12 `hooksmith` CLI:** zero-dependency `listen <slug> --forward` localhost forwarding over SSE.
- **M15 Hold & Respond:** keep the caller waiting and answer manually from the UI/API.
- **M16 Monitors & schedules:** uptime checks with state-change alerts.

## Ideas (PROJECT_SPEC.md §6.4)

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
