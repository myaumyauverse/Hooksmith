# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `1.0.x` | Yes       |
| `< 1.0` | No        |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (SSRF bypasses, XSS, prototype pollution, header injection, template escape bugs, rate-limit evasion, or authentication flaws).

Instead, report privately:

1. Use GitHub **Security Advisories** ("Report a vulnerability" in the Security tab) if enabled on the repository, **or**
2. Contact the maintainer privately using the email listed on the repository owner's GitHub profile (`@myaumyauverse`), or open a minimal tracking request using the abuse/security contact template without posting exploit payloads publicly.

Please include:

- Affected endpoint, file, or component
- Reproduction steps or minimal test case
- Impact and suggested fix if available

We aim to acknowledge reports within **48 hours**, confirm severity within **5 business days**, and release a regression-tested fix as quickly as possible.

## Built-in Security Controls

Hooksmith enforces several baseline defenses documented in [README.md](README.md) and [docs/API.md](docs/API.md):

- **Capability tokens:** `X-Manage-Token` values are random 32-byte tokens stored only as SHA-256 hashes and verified with `crypto.timingSafeEqual`.
- **SSRF guard (`lib/ssrfGuard.js` + `lib/safeFetch.js`):** HTTP/HTTPS only, credentials stripped/rejected, DNS resolved and checked against private/loopback/link-local/NAT64/reserved ranges with **pinned IP lookup** at connect time (when `ALLOW_PRIVATE_TARGETS=false`), manual redirects re-checked per hop, and outbound timeouts/body read caps enforced.
- **No dynamic code execution:** Response templating and automation rule evaluation run via explicit scanners and own-property lookups (`__proto__`, `constructor`, `prototype` blocked; no regex from user input; fixed-host URL template validation).
- **Hook & UI isolation:** Custom hook HTML responses carry `Content-Security-Policy: sandbox`, webhook payloads render as React text only, and CSV exports neutralize spreadsheet formula prefixes.
- **Abuse controls:** Fixed-window per-IP rate limits on `/hook`, `/api`, and bin creation (`POST /api/bins`), concurrent SSE stream caps (`MAX_STREAMS_PER_IP`), `BODY_LIMIT_BYTES` pre-checks after bin lookup, and `BLOCKED_IPS` deny-listing.
