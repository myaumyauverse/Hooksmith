# API Reference

> Why this file exists: one place listing every endpoint with a curl example.

_Endpoints are added here as each milestone ships them. See PROJECT_SPEC.md §5 for the planned surface._

Error shape for all API errors:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

## Configure the response

`PATCH /api/bins/:slug`. Requires the `X-Manage-Token` header (returned once when the bin was created).

Body (partial; send only what changes, unknown keys are rejected, at least one field required):

| Field                  | Rule                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `name`                 | string, up to 100 chars                                                            |
| `response.status`      | integer 200–599                                                                    |
| `response.contentType` | `type/subtype` with optional `; key=value` params, up to 100 chars, no line breaks |
| `response.body`        | string, up to 100KB (may be empty)                                                 |

Fields not sent keep their current values. Every later request to `/hook/:slug` gets this status, content type and body.

```bash
curl -X PATCH http://localhost:5000/api/bins/my-bin \
  -H 'Content-Type: application/json' -H "X-Manage-Token: $TOKEN" \
  -d '{"response":{"status":500,"contentType":"text/plain","body":"down for testing"}}'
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
