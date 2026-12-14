// Why: small static slices of the real Hooksmith UI used by the landing feature sections, so each
// feature is shown as what it looks like in the app rather than only described.
import { MethodBadge, StatusPill } from '../common/Badge.jsx';
import Panel from '../common/Panel.jsx';

export function ResponseFragment() {
  const rows = [
    ['Status', '200'],
    ['Content-Type', 'application/json'],
    ['Delay', '1200 ms ± 200'],
  ];
  const chaos = [
    ['failFirstN', '2', 'err'],
    ['failRatePct', '10%', 'warn'],
    ['dropConnection', 'off', 'neutral'],
  ];
  return (
    <Panel className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2.5">
        <span className="font-mono text-xs text-muted">response · stripe-test</span>
        <StatusPill tone="ok" dot>
          saved
        </StatusPill>
      </div>
      <dl className="divide-y divide-border px-4 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-2.5">
            <dt className="text-muted">{k}</dt>
            <dd className="font-mono text-fg">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-border px-4 py-3">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Body template</p>
        <pre className="mt-2 rounded-[var(--radius-control)] bg-code p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap text-code-fg">
          <code>{`{ "received": "{{request.body.id}}", "env": "{{vars.env}}" }`}</code>
        </pre>
      </div>
      <div className="border-t border-border px-4 py-3">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Chaos</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chaos.map(([k, v, tone]) => (
            <StatusPill key={k} tone={tone}>
              {k} {v}
            </StatusPill>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-2 px-4 py-3">
        <span className="text-sm text-fg">Hold &amp; Respond</span>
        <span className="font-mono text-xs text-muted">1 request open · answer by hand</span>
      </div>
    </Panel>
  );
}

function ToolCard({ title, children }) {
  return (
    <Panel className="flex min-w-0 flex-col gap-3 p-4">
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {children}
    </Panel>
  );
}

export function ReplayCard() {
  return (
    <ToolCard title="Replay with overrides">
      <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        <div className="flex items-center gap-2">
          <MethodBadge method="POST" />
          <span className="min-w-0 truncate text-fg">localhost:3000/webhooks</span>
        </div>
        <p className="text-muted">+ header X-Debug: 1</p>
        <div className="flex gap-1.5">
          <StatusPill tone="ok">200 OK</StatusPill>
          <StatusPill tone="neutral">38ms</StatusPill>
        </div>
      </div>
    </ToolCard>
  );
}

export function DiffCard() {
  return (
    <ToolCard title="Diff two requests">
      <pre className="rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
        <code>
          <span className="block text-muted">{'  "type": "charge.succeeded",'}</span>
          <span className="block bg-err-bg text-err">{'- "amount": 4900,'}</span>
          <span className="block bg-ok-bg text-ok">{'+ "amount": 5900,'}</span>
          <span className="block bg-ok-bg text-ok">{'+ "coupon": "WINTER"'}</span>
        </code>
      </pre>
    </ToolCard>
  );
}

export function SignatureCard() {
  return (
    <ToolCard title="Verify HMAC signatures">
      <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        <p className="truncate text-muted">Stripe-Signature: t=17340,v1=8a4f…</p>
        <StatusPill tone="ok" dot>
          valid · sha256
        </StatusPill>
        <p className="truncate text-muted">X-Hub-Signature-256: sha256=91c0…</p>
        <StatusPill tone="err" dot>
          mismatch · wrong secret
        </StatusPill>
      </div>
    </ToolCard>
  );
}

export function TemplateCard() {
  const rows = [
    ['{{request.body.data.object.customer}}', 'cus_Q9x41m'],
    ['{{request.headers.user-agent}}', 'Stripe/1.0'],
    ['{{vars.env}}', 'staging'],
  ];
  return (
    <ToolCard title="Template the reply">
      <dl className="space-y-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-x-3">
            <dt className="min-w-0 break-all text-fg">{k}</dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
      </dl>
    </ToolCard>
  );
}
