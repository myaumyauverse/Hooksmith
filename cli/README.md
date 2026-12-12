# `@hooksmith/cli`

Zero-dependency Node.js CLI for streaming live requests from a Hooksmith bin to your local development server over Server-Sent Events (SSE).

## Why use the CLI?

When Hooksmith runs on a hosted server, its SSRF guard prevents server-side rules and replays from reaching private addresses such as `localhost` or `127.0.0.1`. `hooksmith listen` runs on your machine, subscribes to your bin's SSE stream, and forwards each captured webhook locally without opening firewall ports or needing CORS.

- **Zero dependencies**: uses only Node.js >= 20 built-ins (`fetch`, `node:perf_hooks`, `node:test`).
- **Auto-reconnect with resume**: tracks `Last-Event-ID`, backs off exponentially on network drops, and skips overlapping replay events.
- **Resilient**: target connection errors or timeouts are logged without crashing the listener.

## Usage

From the repository root:

```bash
node cli/bin.js listen <slug> --forward <target> [options]
```

Or link the workspace binary locally:

```bash
npm link -w cli
hooksmith listen <slug> --forward :3000
```

## Options

| Flag            | Alias | Required | Default                 | Description                                                                                                      |
| --------------- | ----- | -------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `--forward`     | `-f`  | Yes      | —                       | Local target URL (`http://localhost:3000`, `http://localhost:3000/webhooks`) or port shorthand (`:3000`, `3000`) |
| `--server`      | `-s`  | No       | `http://localhost:5000` | Hooksmith backend base URL (also reads `HOOKSMITH_SERVER` env var)                                               |
| `--path-prefix` | `-p`  | No       | `""`                    | Path prefix prepended before the captured request path (e.g. `/api`)                                             |
| `--help`        | `-h`  | No       | —                       | Print usage help and exit                                                                                        |

## Examples

Forward a local Hooksmith bin to a local Express/Next server on port `3000`:

```bash
node cli/bin.js listen a1b2c3d4 --forward :3000
```

Listen to a hosted Hooksmith instance and prepend `/webhooks` to every captured path:

```bash
node cli/bin.js listen stripe-dev \
  --server https://hooksmith.example.com \
  --forward http://127.0.0.1:4000 \
  --path-prefix /webhooks
```

## Output

On connection:

```text
Listening to https://hooksmith.example.com/hook/stripe-dev -> http://127.0.0.1:4000/webhooks
POST /webhooks/checkout  200  14ms
GET /webhooks/ping?check=1  204  3ms
POST /webhooks/checkout  ERR  5ms  (ECONNREFUSED: connect ECONNREFUSED 127.0.0.1:4000)
```

## Request Forwarding Details

- **Headers**: Hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `proxy-connection`, `te`, `trailer`, `transfer-encoding`, `upgrade`, `host`, `content-length` — matching `backend/src/lib/headers.js`), `expect`, and malformed headers are stripped before sending.
- **Methods & Bodies**: `GET` and `HEAD` requests omit the body. Binary payloads (`isBinary: true`) are decoded from base64 back into raw bytes before forwarding.
- **Query strings**: Original query parameters from `fullUrl` or `query` are preserved on the forwarded URL.
- **Exit behavior**: Stops cleanly on `SIGINT`/`SIGTERM`, or exits with status `1` if the bin returns `404` (missing or expired).
