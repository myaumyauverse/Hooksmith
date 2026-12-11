# API Reference

> Why this file exists: one place listing every endpoint with a curl example.

_Endpoints are added here as each milestone ships them. See PROJECT_SPEC.md §5 for the planned surface._

Error shape for all API errors:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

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
