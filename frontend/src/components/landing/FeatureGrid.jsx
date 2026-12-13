// Why: four 2-column capability blocks showing Hooksmith's real UI fragments instead of text cards.
import { MethodBadge, StatusPill } from '../common/Badge.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';

const BLOCKS = [
  {
    category: 'Simulate',
    title: 'Answer callers on your terms',
    body: 'Control status codes, headers, CORS preflights, jittered latency up to 30s, dynamic {{ }} templates, chaos failure rates, or pause incoming hits live with Hold & Respond.',
    fragment: (
      <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill tone="warn">hold · 15s</StatusPill>
          <StatusPill tone="info">delay 800ms ±20%</StatusPill>
          <StatusPill tone="err">chaos 1/3 503</StatusPill>
        </div>
        <p className="text-muted">
          body: <span className="text-fg">{'{"ack":"{{request.body.id}}","hit":{{hit}}}'}</span>
        </p>
      </div>
    ),
  },
  {
    category: 'Debug',
    title: 'Replay, diff, verify, copy cURL',
    body: 'Re-send any captured webhook with header or body overrides through SSRF-guarded fetch, diff two payloads node-by-node, verify HMAC signatures cleanly, and copy POSIX-safe cURL.',
    fragment: (
      <div className="space-y-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-ok">Stripe-Signature verified (timingSafeEqual)</span>
          <MethodBadge method="POST" />
        </div>
        <p className="text-warn">~ data.object.amount: 4900 → 5900</p>
        <p className="text-ok">+ data.object.coupon: &quot;BETA20&quot;</p>
      </div>
    ),
  },
  {
    category: 'Automate',
    title: 'Rules, durable jobs & monitors',
    body: 'Evaluate safe field conditions to override replies or enqueue Mongo-backed HTTP forwards and Slack/Discord alerts with exponential backoff, dead-letter retry, and uptime probes.',
    fragment: (
      <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-fg">IF body.type == &quot;payment_failed&quot;</span>
          <StatusPill tone="ok">job done</StatusPill>
        </div>
        <div className="flex items-center justify-between gap-2 text-muted">
          <span>Monitor: api.service/health (60s)</span>
          <StatusPill tone="ok" dot>
            up · 42ms
          </StatusPill>
        </div>
      </div>
    ),
  },
  {
    category: 'Ship locally',
    title: 'Bridge to localhost, redact & export',
    body: 'Forward live SSE traffic straight to localhost:3000 with the zero-dependency CLI (Last-Event-ID resume), redact secrets before storage, and export full JSON, CSV, or HAR.',
    fragment: (
      <div className="space-y-1.5 rounded-[var(--radius-control)] border border-border bg-code p-3 font-mono text-xs text-code-fg">
        <p>
          <span className="text-accent">$</span> hooksmith listen stripe-test --forward :3000
        </p>
        <p className="text-muted">POST /webhooks/stripe → 200 (11ms) · x-api-key [REDACTED]</p>
      </div>
    ),
  },
];

export default function FeatureGrid() {
  return (
    <div aria-label="Features" className="grid gap-4 md:grid-cols-2">
      {BLOCKS.map((block) => (
        <Panel
          key={block.category}
          className="flex flex-col justify-between gap-4 p-5 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:border-border-strong"
        >
          <div>
            <SectionLabel>{block.category}</SectionLabel>
            <h3 className="mt-1.5 text-lg font-semibold tracking-tight text-fg">{block.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{block.body}</p>
          </div>
          {block.fragment}
        </Panel>
      ))}
    </div>
  );
}
