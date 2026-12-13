// Why: self-contained developer reference tab backed by real Hooksmith API/CLI/template contracts.
import { useEffect, useRef, useState } from 'react';
import Button from '../common/Button.jsx';
import CodeBlock from '../common/CodeBlock.jsx';
import { ExternalLinkIcon } from '../common/icons.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../common/Table.jsx';
import { apiUrl } from '../../api/baseUrl.js';

const SECTIONS = [
  { id: 'overview', label: 'Overview & Limits' },
  { id: 'templates', label: 'Response Templates' },
  { id: 'signatures', label: 'Signature Verification' },
  { id: 'hold-monitors', label: 'Hold & Monitors' },
  { id: 'cli', label: 'Localhost CLI' },
  { id: 'api', label: 'API & Auth Model' },
];

const LIMITS_ROWS = [
  ['Body size cap', '1 MB raw payload (`413` above limit); binary payloads stored as base64'],
  ['Retention', '10 to 5,000 requests per bin; sliding TTL 1h, 1d, 7d, 30d, or never'],
  ['Hold & Respond', 'response.listenSeconds 0–30s; manual reply or fallback before socket closes'],
  ['Rule engine', 'Up to 10 rules per bin, max 3 hops (`x-hooksmith-hops`), no regex or eval'],
  ['Monitors', 'Up to 10 monitors per bin, 30s–24h cadence, 1s–15s timeout, 30-check history'],
  ['Exports', 'Streamed JSON, CSV (formula-escaped), and HAR 1.2 — zero feature gates'],
];

const TEMPLATE_ROWS = [
  ['{{request.body.a.b}}', 'Parsed JSON/form field (`items.0` for arrays); raw text fallback'],
  ['{{request.headers.x-name}}', 'Lowercased header value from the captured request'],
  ['{{request.query.key}}', 'Query parameter value'],
  ['{{hit}}', 'Atomic 1-based per-bin sequence number'],
  ['{{uuid}} / {{now}} / {{timestamp}}', 'Fresh UUID v4, ISO timestamp, or epoch milliseconds'],
  ['{{random.int 1 100}}', 'Random integer (0–999999 if range omitted)'],
  ['{{vars.name}}', 'Write-only bin variable referenced safely inside templates & rules'],
];

const SIG_ROWS = [
  ['auto', 'Detects Stripe, GitHub, Razorpay (`X-Razorpay-Signature`), else generic'],
  ['stripe', 'Checks `Stripe-Signature` `t=` + `v1=` over `"<t>.<body>"` within 300s window'],
  ['github', 'Checks `X-Hub-Signature-256` (`sha256=<hex>`) over exact raw bytes'],
  ['generic', 'Custom header, algo (`sha256`/`sha1`/`sha512`), `hex`/`base64`, optional prefix'],
];

export default function DocsTab({ onCreateClick }) {
  const [activeId, setActiveId] = useState(SECTIONS[0].id);
  const manualUntilRef = useRef(0);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return undefined;
    const els = SECTIONS.map((s) => document.getElementById(`docs-${s.id}`)).filter(Boolean);
    if (els.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualUntilRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          setActiveId(visible[0].target.id.replace(/^docs-/, ''));
        }
      },
      { rootMargin: '-20% 0px -60% 0px', threshold: 0.05 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  function jumpTo(id) {
    manualUntilRef.current = Date.now() + 600;
    setActiveId(id);
    document.getElementById(`docs-${id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  return (
    <section id="docs-reference" aria-labelledby="docs-title" className="pt-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <SectionLabel>Documentation</SectionLabel>
          <h1
            id="docs-title"
            className="mt-2 text-[28px] leading-tight font-semibold tracking-tight text-fg sm:text-[40px]"
          >
            Hooksmith Developer Reference
          </h1>
          <p className="mt-2 text-base text-muted">
            API authentication, response templates, signature verification, Hold &amp; Respond,
            monitors, and the localhost SSE CLI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={apiUrl('/api/docs')}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-fg transition-colors hover:bg-surface-2"
          >
            <span>OpenAPI Swagger UI</span>
            <ExternalLinkIcon />
          </a>
          {onCreateClick && (
            <Button variant="primary" size="md" onClick={onCreateClick}>
              Create playground
            </Button>
          )}
        </div>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[220px_1fr] lg:items-start">
        <nav aria-label="Documentation sections" className="lg:sticky lg:top-20">
          <ul className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {SECTIONS.map((section) => {
              const active = section.id === activeId;
              return (
                <li key={section.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpTo(section.id)}
                    aria-current={active ? 'location' : undefined}
                    className={`w-full rounded-[var(--radius-control)] border px-3 py-2 text-left text-sm transition-colors duration-150 ${
                      active
                        ? 'border-border-strong bg-surface font-medium text-fg'
                        : 'border-transparent text-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    {section.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-8">
          <Panel id="docs-overview" className="p-5">
            <SectionLabel>01 · Overview &amp; Limits</SectionLabel>
            <h2 className="mt-1.5 text-xl font-semibold text-fg">
              Capability model &amp; hard limits
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Hooksmith requires zero user accounts. Your bin{' '}
              <code className="font-mono">slug</code> grants read access to captured hits; creating
              a bin issues a one-time 64-hex <code className="font-mono">X-Manage-Token</code>{' '}
              stored as a SHA-256 hash on the server and kept in your browser.
            </p>
            <div className="mt-4">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Limit / Setting</TableHeaderCell>
                    <TableHeaderCell>Enforced Behaviour</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {LIMITS_ROWS.map(([name, desc]) => (
                    <TableRow key={name}>
                      <TableCell mono className="whitespace-nowrap">
                        {name}
                      </TableCell>
                      <TableCell>{desc}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel id="docs-templates" className="p-5">
            <SectionLabel>02 · Response Templates</SectionLabel>
            <h2 className="mt-1.5 text-xl font-semibold text-fg">
              Safe placeholders (no code execution)
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Enable <code className="font-mono">response.templating</code> to echo fields from the
              stored request into the response body. Prototype keys and unknown expressions expand
              to empty string, and output is capped at 100 KB.
            </p>
            <div className="mt-4">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Token</TableHeaderCell>
                    <TableHeaderCell>Resolves To</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {TEMPLATE_ROWS.map(([token, desc]) => (
                    <TableRow key={token}>
                      <TableCell mono className="whitespace-nowrap">
                        {token}
                      </TableCell>
                      <TableCell>{desc}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel id="docs-signatures" className="p-5">
            <SectionLabel>03 · Signature Verification</SectionLabel>
            <h2 className="mt-1.5 text-xl font-semibold text-fg">
              Constant-time HMAC checks on raw bytes
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Secrets are write-only and never returned by read APIs. Verification runs on the exact
              raw bytes received using <code className="font-mono">crypto.timingSafeEqual</code>.
            </p>
            <div className="mt-4">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Scheme</TableHeaderCell>
                    <TableHeaderCell>Validation Rule</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {SIG_ROWS.map(([scheme, rule]) => (
                    <TableRow key={scheme}>
                      <TableCell mono>{scheme}</TableCell>
                      <TableCell>{rule}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel id="docs-hold-monitors" className="space-y-4 p-5">
            <div>
              <SectionLabel>04 · Hold &amp; Respond &amp; Monitors</SectionLabel>
              <h2 className="mt-1.5 text-xl font-semibold text-fg">
                Live manual replies &amp; scheduled probes
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Set <code className="font-mono">response.listenSeconds</code> (1–30) to keep callers
                waiting while answering manually via{' '}
                <code className="font-mono">POST /api/requests/:id/respond</code>. Create up to 10
                endpoint monitors per bin via{' '}
                <code className="font-mono">/api/bins/:slug/monitors</code>; notifications fire only
                on <code className="font-mono">up ↔ down</code> transitions.
              </p>
            </div>
            <CodeBlock
              title="Manual reply to a pending held request"
              code={`curl -X POST http://localhost:5000/api/requests/<id>/respond \\
  -H 'Content-Type: application/json' \\
  -H 'X-Manage-Token: <manage-token>' \\
  -d '{"status":200,"contentType":"application/json","body":"{\\"handled\\":true}"}'`}
            />
          </Panel>

          <Panel id="docs-cli" className="space-y-4 p-5">
            <div>
              <SectionLabel>05 · Localhost CLI</SectionLabel>
              <h2 className="mt-1.5 text-xl font-semibold text-fg">
                Zero-dependency SSE tunnel to localhost
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Streams captured requests over Server-Sent Events with{' '}
                <code className="font-mono">Last-Event-ID</code> reconnects, deduplication, and
                hop-by-hop header stripping.
              </p>
            </div>
            <CodeBlock
              title="cli/bin.js listen"
              code={`node cli/bin.js listen my-stripe-test \\
  --server https://hooksmith-api.onrender.com \\
  --forward http://localhost:3000 \\
  --path-prefix /webhooks`}
            />
          </Panel>

          <Panel id="docs-api" className="space-y-4 p-5">
            <div>
              <SectionLabel>06 · API &amp; SSRF Protection</SectionLabel>
              <h2 className="mt-1.5 text-xl font-semibold text-fg">
                Key REST endpoints &amp; outbound guards
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Every outbound HTTP request (replay, automation actions, monitors) runs through{' '}
                <code className="font-mono">safeFetch</code> with private IP/CIDR blocking, pinned
                DNS lookups against rebinding, and manual redirect validation.
              </p>
            </div>
            <CodeBlock
              title="Core bin lifecycle endpoints"
              code={`POST   /api/bins                       # Create bin (optional alias)
GET    /api/bins/:slug                 # Read bin config
PATCH  /api/bins/:slug                 # Update response, chaos, retention, redaction (token)
DELETE /api/bins/:slug                 # Delete bin, requests, jobs, monitors (token)
ALL    /hook/:slug/*                   # Capture any HTTP webhook
GET    /api/bins/:slug/stream          # Live SSE stream (supports Last-Event-ID)
GET    /api/bins/:slug/export?format=  # Free json | csv | har download`}
            />
          </Panel>
        </div>
      </div>
    </section>
  );
}
