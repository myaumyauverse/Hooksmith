// Why: deterministic live-looking workspace preview in the landing hero (no network/API calls).
import { useState } from 'react';
import { MethodBadge, StatusPill } from '../common/Badge.jsx';
import Panel from '../common/Panel.jsx';
import Tabs from '../common/Tabs.jsx';

const SCRIPTED_HITS = [
  {
    id: 'h1',
    method: 'POST',
    path: '/hook/stripe-test',
    status: 200,
    tone: 'ok',
    latency: '12ms',
    sig: 'Stripe signature valid',
    sigTone: 'ok',
    curl: `curl -X POST https://hooksmith.dev/hook/stripe-test -H 'Stripe-Signature: t=17340,v1=8a4f…' -d '{"type":"invoice.payment_failed"}'`,
    json: `{
  "id": "evt_1QXk9P2eZvKYlo2C",
  "type": "invoice.payment_failed",
  "data": {
    "object": {
      "customer": "cus_Q9x41m",
      "amount_due": 4900,
      "currency": "usd"
    }
  }
}`,
  },
  {
    id: 'h2',
    method: 'POST',
    path: '/hook/stripe-test',
    status: '503 chaos',
    tone: 'warn',
    latency: '400ms',
    sig: 'Chaos failFirstN (1/2)',
    sigTone: 'warn',
    curl: `curl -X POST https://hooksmith.dev/hook/stripe-test -H 'Content-Type: application/json' -d '{"type":"charge.succeeded"}'`,
    json: `{
  "ok": false,
  "chaos": "failFirstN",
  "replyStatus": 503,
  "retryAfter": "auto"
}`,
  },
  {
    id: 'h3',
    method: 'GET',
    path: '/hook/health',
    status: 200,
    tone: 'ok',
    latency: '4ms',
    sig: 'Monitor probe up',
    sigTone: 'ok',
    curl: `curl -sS https://hooksmith.dev/hook/health`,
    json: `{
  "probe": "billing-endpoint",
  "expectedStatus": 200,
  "state": "up"
}`,
  },
];

const MOCK_TABS = [
  { id: 'body', label: 'Body' },
  { id: 'headers', label: 'Headers', count: 4 },
  { id: 'overview', label: 'Overview' },
];

export default function LandingHeroMock() {
  const [selectedId, setSelectedId] = useState(SCRIPTED_HITS[0].id);
  const [replayedId, setReplayedId] = useState(null);
  const active = SCRIPTED_HITS.find((h) => h.id === selectedId) ?? SCRIPTED_HITS[0];

  return (
    <Panel className="hs-animate-in overflow-hidden" aria-label="Hooksmith live workspace preview">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-border-strong" aria-hidden="true" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-border-strong" aria-hidden="true" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-border-strong" aria-hidden="true" />
          <span className="ml-2 font-mono text-xs text-muted">hooksmith / b / stripe-test</span>
        </div>
        <StatusPill tone="ok" dot>
          SSE live
        </StatusPill>
      </div>

      <div className="grid divide-y divide-border md:grid-cols-[230px_1fr] md:divide-x md:divide-y-0">
        <ul aria-label="Sample captured requests" className="divide-y divide-border bg-surface">
          {SCRIPTED_HITS.map((hit) => {
            const isSelected = hit.id === active.id;
            return (
              <li key={hit.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(hit.id)}
                  className={`flex w-full flex-col gap-1.5 border-l-2 px-3 py-2.5 text-left transition-colors duration-150 ${
                    isSelected
                      ? 'border-accent bg-accent-tint'
                      : 'border-transparent hover:bg-surface-2'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <MethodBadge method={hit.method} />
                    <StatusPill tone={hit.tone}>{hit.status}</StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="truncate text-fg">{hit.path}</span>
                    <span className="shrink-0 text-muted">{hit.latency}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex min-w-0 flex-col bg-surface p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <MethodBadge method={active.method} />
              <span className="truncate font-mono text-xs text-fg">{active.path}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={active.sigTone} dot>
                {active.sig}
              </StatusPill>
              {replayedId === active.id ? (
                <StatusPill tone="ok">Replayed → localhost:3000 · 200</StatusPill>
              ) : (
                <button
                  type="button"
                  onClick={() => setReplayedId(active.id)}
                  className="inline-flex min-h-7 items-center rounded-[var(--radius-control)] border border-border-strong bg-surface-2 px-2.5 text-xs font-medium text-fg transition-[background-color,transform] duration-150 hover:bg-surface active:translate-y-px"
                >
                  Replay
                </button>
              )}
            </div>
          </div>

          <Tabs
            tabs={MOCK_TABS}
            value="body"
            onChange={() => {}}
            ariaLabel="Preview inspector tabs"
            idPrefix="hero-mock"
          />

          <pre className="mt-2.5 overflow-x-auto rounded-[var(--radius-control)] border border-border bg-code p-3 font-mono text-xs leading-relaxed text-code-fg">
            <code>{active.json}</code>
          </pre>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-border bg-code px-3 py-2 font-mono text-xs text-code-fg">
        <span className="shrink-0 text-accent">$</span>
        <span className="min-w-0 break-all text-muted">{active.curl}</span>
      </div>
    </Panel>
  );
}
