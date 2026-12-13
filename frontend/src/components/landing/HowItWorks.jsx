// Why: 8-step interactive walkthrough with sticky scroll-spy sidebar and quick "Try it" jump to bin creation.
import { useEffect, useRef, useState } from 'react';
import { MethodBadge, StatusPill } from '../common/Badge.jsx';
import Button from '../common/Button.jsx';
import CodeBlock from '../common/CodeBlock.jsx';
import { ChevronRightIcon } from '../common/icons.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';

const STEPS = [
  {
    id: 'create-bin',
    number: '01',
    title: 'Create a webhook bin',
    description:
      'Pick a custom alias or generate a random slug. Hooksmith creates an instant /hook/<slug> URL and stores your SHA-256 hashed manage token in this browser — no account required.',
    suggestedAlias: 'my-stripe-test',
    previewTitle: 'hooksmith · instant bin',
    previewKind: 'bin',
  },
  {
    id: 'catch-live',
    number: '02',
    title: 'Catch any request live',
    description:
      'Point Stripe, GitHub, Razorpay, Shopify, Slack, or curl at your hook URL. Every HTTP method and payload up to 1 MB streams live over SSE, or fire signed test hits in one click.',
    suggestedAlias: 'live-webhooks',
    previewTitle: 'terminal · catch hit',
    previewKind: 'catch',
  },
  {
    id: 'shape-reply',
    number: '03',
    title: 'Shape replies & simulate chaos',
    description:
      'Return custom status codes, headers, jittered delays (0–30 s), {{request.body.id}} templates, or inject failFirstN, failRatePct, and dropped sockets to test caller retry logic.',
    suggestedAlias: 'chaos-lab',
    previewTitle: 'response · chaos + template',
    previewKind: 'chaos',
  },
  {
    id: 'hold-respond',
    number: '04',
    title: 'Hold & respond live',
    description:
      'Enable listenSeconds (up to 30s) to hold an incoming webhook open while you inspect it and send a manual 200/400/500 reply from the Respond-now panel before the countdown expires.',
    suggestedAlias: 'hold-lab',
    previewTitle: 'inspector · respond now',
    previewKind: 'hold',
  },
  {
    id: 'inspect-verify',
    number: '05',
    title: 'Inspect, verify & redact',
    description:
      'Explore parsed JSON trees, verify GitHub/Stripe/Razorpay HMAC signatures with constant-time compare, redact headers or body keys on ingest, diff payloads, and export JSON, CSV, or HAR.',
    suggestedAlias: 'sig-check',
    previewTitle: 'inspector · verify & diff',
    previewKind: 'inspect',
  },
  {
    id: 'automate-rules',
    number: '06',
    title: 'Automate with rules & retries',
    description:
      'Match request fields cleanly (zero regex/eval) to override responses or enqueue durable Mongo-backed forwards, HTTP calls, and Slack/Discord alerts with exponential backoff.',
    suggestedAlias: 'billing-rules',
    previewTitle: 'rules · durable queue',
    previewKind: 'rules',
  },
  {
    id: 'schedule-monitors',
    number: '07',
    title: 'Schedule endpoint monitors',
    description:
      'Probe external HTTP endpoints on a 30s–24h cadence through SSRF-guarded fetch, validate expected status or body keywords, and alert Slack/Discord only on up ↔ down transitions.',
    suggestedAlias: 'uptime-watch',
    previewTitle: 'monitors · scheduled probe',
    previewKind: 'monitors',
  },
  {
    id: 'forward-cli',
    number: '08',
    title: 'Forward live traffic to localhost',
    description:
      'Stream incoming webhooks straight from a hosted Hooksmith instance to localhost:3000 with the zero-dependency CLI over SSE with Last-Event-ID resume — no open ports needed.',
    suggestedAlias: 'local-tunnel',
    previewTitle: 'cli · hooksmith listen',
    previewKind: 'cli',
  },
];

function StepPreview({ step }) {
  switch (step.previewKind) {
    case 'bin':
      return (
        <div className="space-y-2.5 font-mono text-xs">
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5">
            <span className="truncate text-fg">
              https://hooksmith.dev/hook/<span className="text-accent">my-stripe-test</span>
            </span>
            <StatusPill tone="ok">ready</StatusPill>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[var(--radius-control)] border border-border bg-surface p-2">
              <p className="text-[11px] text-muted">RETENTION</p>
              <p className="mt-0.5 text-fg">10–5,000 · 7d</p>
            </div>
            <div className="rounded-[var(--radius-control)] border border-border bg-surface p-2">
              <p className="text-[11px] text-muted">MANAGE KEY</p>
              <p className="mt-0.5 text-fg">hashed SHA-256</p>
            </div>
          </div>
        </div>
      );
    case 'catch':
      return (
        <div className="space-y-2">
          <CodeBlock
            copyable={false}
            code={`curl -X POST http://localhost:5000/hook/live-webhooks \\
  -H 'Content-Type: application/json' \\
  -d '{"type":"checkout.completed","amount":4900}'`}
          />
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-surface px-2.5 py-1.5 font-mono text-xs">
            <span className="flex items-center gap-2">
              <MethodBadge method="POST" />
              <span className="text-fg">/live-webhooks</span>
            </span>
            <StatusPill tone="ok" dot>
              200 · SSE live
            </StatusPill>
          </div>
        </div>
      );
    case 'chaos':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex flex-wrap gap-1.5">
            <StatusPill tone="warn">failFirstN: 2</StatusPill>
            <StatusPill tone="info">delay: 1200ms</StatusPill>
            <StatusPill tone="neutral">templating: on</StatusPill>
          </div>
          <CodeBlock
            copyable={false}
            code={`Hit #1 → 503 {"ok":false,"chaos":"failFirstN"}
Hit #2 → 503 {"ok":false,"chaos":"failFirstN"}
Hit #3 → 200 {"received":"{{request.body.id}}","hit":3}`}
          />
        </div>
      );
    case 'hold':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-warn-border bg-warn-bg px-2.5 py-1.5 text-warn">
            <span>Holding socket open · auto-reply in 14s</span>
            <StatusPill tone="warn">pending</StatusPill>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <StatusPill tone="ok">200 OK</StatusPill>
            <StatusPill tone="warn">400 Bad Request</StatusPill>
            <StatusPill tone="err">500 Error</StatusPill>
          </div>
        </div>
      );
    case 'inspect':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-surface px-2.5 py-1.5">
            <StatusPill tone="ok" dot>
              Stripe-Signature valid
            </StatusPill>
            <span className="text-muted">timingSafeEqual</span>
          </div>
          <div className="space-y-1 rounded-[var(--radius-control)] border border-border bg-surface-2 p-2.5">
            <p className="text-warn">~ data.object.amount: 999 → 1099</p>
            <p className="text-ok">+ data.object.coupon: &quot;SAVE10&quot;</p>
            <p className="text-muted">authorization: &quot;[REDACTED]&quot;</p>
          </div>
        </div>
      );
    case 'rules':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="rounded-[var(--radius-control)] border border-border bg-surface-2 p-2.5">
            <p className="text-muted">
              IF <span className="text-fg">body.type == invoice.payment_failed</span>
            </p>
            <p className="mt-1 text-fg">
              THEN notify Discord (<span className="text-accent">{'{{vars.alert_url}}'}</span>) +
              forward
            </p>
          </div>
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-surface px-2.5 py-1.5">
            <span className="text-fg">Job #19 · attempt 2/3</span>
            <StatusPill tone="ok">done</StatusPill>
          </div>
        </div>
      );
    case 'monitors':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-surface px-2.5 py-1.5">
            <span className="truncate text-fg">GET https://api.example.com/health</span>
            <StatusPill tone="ok" dot>
              up · 38ms
            </StatusPill>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-surface-2 p-2.5 text-muted">
            every 60s · expect 200 · notify Discord on up ↔ down
          </div>
        </div>
      );
    case 'cli':
    default:
      return (
        <CodeBlock
          copyable={false}
          code={`$ node cli/bin.js listen local-tunnel --forward :3000
Listening to .../hook/local-tunnel -> http://localhost:3000
POST /webhooks/stripe  200  11ms
GET  /webhooks/ping    204  4ms`}
        />
      );
  }
}

export default function HowItWorks({ onTryStep }) {
  const [activeId, setActiveId] = useState(STEPS[0].id);
  const manualUntilRef = useRef(0);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return undefined;
    const elements = STEPS.map((s) => document.getElementById(`how-step-${s.id}`)).filter(Boolean);
    if (elements.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualUntilRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          setActiveId(visible[0].target.id.replace(/^how-step-/, ''));
        }
      },
      { rootMargin: '-20% 0px -60% 0px', threshold: 0.05 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  function selectStep(stepId) {
    manualUntilRef.current = Date.now() + 600;
    setActiveId(stepId);
    const target = document.getElementById(`how-step-${stepId}`);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  return (
    <section id="how-it-works" aria-labelledby="how-it-works-title" className="pt-2">
      <div className="max-w-2xl">
        <SectionLabel>How it works</SectionLabel>
        <h1
          id="how-it-works-title"
          className="mt-2 text-[28px] leading-tight font-semibold tracking-tight text-fg sm:text-[40px]"
        >
          Your first webhook bin in 2 minutes
        </h1>
        <p className="mt-2 text-base text-muted">
          Eight end-to-end workflows from instant webhook capture and Hold &amp; Respond to durable
          rules, scheduled probes, and local tunneling.
        </p>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[240px_1fr] lg:items-start">
        <nav aria-label="Walkthrough steps" className="lg:sticky lg:top-20">
          <ol className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((step) => {
              const active = step.id === activeId;
              return (
                <li key={step.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => selectStep(step.id)}
                    aria-current={active ? 'step' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-[var(--radius-control)] border px-3 py-2 text-left text-sm transition-colors duration-150 ${
                      active
                        ? 'border-border-strong bg-surface font-medium text-fg'
                        : 'border-transparent text-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    <span className={`font-mono text-xs ${active ? 'text-accent' : 'text-muted'}`}>
                      {step.number}
                    </span>
                    <span className="truncate">{step.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="space-y-6">
          {STEPS.map((step) => {
            const active = step.id === activeId;
            return (
              <Panel
                key={step.id}
                id={`how-step-${step.id}`}
                onMouseEnter={() => setActiveId(step.id)}
                className={`grid gap-5 p-5 transition-colors duration-150 sm:grid-cols-[1fr_1.1fr] sm:items-center ${
                  active ? 'border-border-strong' : ''
                }`}
              >
                <div>
                  <p className="font-mono text-xs font-semibold text-accent">
                    Step {Number(step.number)}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-fg">
                    {step.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{step.description}</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={() => onTryStep?.(step.suggestedAlias)}
                  >
                    <span>Try it</span>
                    <ChevronRightIcon />
                  </Button>
                </div>

                <div className="overflow-hidden rounded-[var(--radius-control)] border border-border bg-surface-2">
                  <div className="flex items-center gap-1.5 border-b border-border bg-surface px-3 py-2">
                    <span className="h-2 w-2 rounded-[2px] bg-border-strong" aria-hidden="true" />
                    <span className="h-2 w-2 rounded-[2px] bg-border-strong" aria-hidden="true" />
                    <span className="h-2 w-2 rounded-[2px] bg-border-strong" aria-hidden="true" />
                    <span className="ml-2 truncate font-mono text-xs text-muted">
                      {step.previewTitle}
                    </span>
                  </div>
                  <div className="p-3">
                    <StepPreview step={step} />
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
    </section>
  );
}
