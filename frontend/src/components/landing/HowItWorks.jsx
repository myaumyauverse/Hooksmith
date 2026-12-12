// Why: interactive walkthrough on the landing page explaining Hooksmith's core workflows with
// realistic UI/terminal previews and quick "Try it" actions that jump straight to bin creation.
import { useState } from 'react';

const STEPS = [
  {
    id: 'create-bin',
    number: '01',
    title: 'Create a webhook bin',
    description:
      'Pick a custom alias or generate a random slug. Hooksmith creates an instant /hook/<slug> URL and stores your one-time manage token locally — no signup required.',
    suggestedAlias: 'my-stripe-test',
    previewTitle: 'hooksmith · instant bin',
    previewKind: 'bin',
  },
  {
    id: 'catch-live',
    number: '02',
    title: 'Catch any request live',
    description:
      'Point Stripe, GitHub, Razorpay, or curl at your hook URL. Requests of any method or body arrive over Server-Sent Events with zero refresh, or fire signed samples with one click.',
    suggestedAlias: 'live-webhooks',
    previewTitle: 'terminal · catch hit',
    previewKind: 'catch',
  },
  {
    id: 'shape-reply',
    number: '03',
    title: 'Shape replies & simulate chaos',
    description:
      'Return custom status codes, headers, jittered delays (0–30 s), {{request.body.id}} templates, or inject 503s and dropped sockets to test caller retry logic.',
    suggestedAlias: 'chaos-lab',
    previewTitle: 'response · chaos + template',
    previewKind: 'chaos',
  },
  {
    id: 'inspect-verify',
    number: '04',
    title: 'Inspect, verify & redact',
    description:
      'Browse parsed JSON trees, verify GitHub/Stripe/Razorpay HMAC signatures, redact sensitive headers or keys on ingest, diff two payloads, and export free JSON, CSV, or HAR.',
    suggestedAlias: 'sig-check',
    previewTitle: 'inspector · verify & diff',
    previewKind: 'inspect',
  },
  {
    id: 'automate-rules',
    number: '05',
    title: 'Automate with rules & retries',
    description:
      'Match fields (body.type == invoice.payment_failed) to override answers or enqueue durable Mongo-backed forwards, HTTP calls, and Slack/Discord alerts with exponential backoff.',
    suggestedAlias: 'billing-rules',
    previewTitle: 'rules · durable queue',
    previewKind: 'rules',
  },
  {
    id: 'forward-cli',
    number: '06',
    title: 'Forward live traffic to localhost',
    description:
      'Stream incoming webhooks straight from a hosted Hooksmith server to localhost:3000 with the zero-dependency CLI over SSE — no ngrok ports or CORS tweaks needed.',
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
          <div className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <span className="truncate text-slate-700">
              https://hooksmith.dev/hook/<span className="text-indigo-600">my-stripe-test</span>
            </span>
            <span className="ml-2 shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
              ready
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] text-slate-400">RETENTION</p>
              <p className="mt-0.5 text-slate-700">1,000 reqs · 7d</p>
            </div>
            <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] text-slate-400">MANAGE TOKEN</p>
              <p className="mt-0.5 text-slate-700">saved in browser</p>
            </div>
          </div>
        </div>
      );
    case 'catch':
      return (
        <div className="space-y-2 font-mono text-xs">
          <pre className="overflow-x-auto rounded bg-code p-3 text-[11px] leading-relaxed text-code-fg">
            {`curl -X POST http://localhost:5000/hook/live-webhooks \\
  -H 'Content-Type: application/json' \\
  -d '{"type":"checkout.completed","amount":4900}'`}
          </pre>
          <div className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
            <span>
              <span className="font-semibold text-emerald-700">POST</span>{' '}
              <span className="text-slate-700">/live-webhooks</span>
            </span>
            <span className="text-slate-500">200 · SSE live</span>
          </div>
        </div>
      );
    case 'chaos':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">failFirstN: 2</span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">delay: 1200ms</span>
            <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">templating: on</span>
          </div>
          <pre className="overflow-x-auto rounded bg-code p-3 text-[11px] leading-relaxed text-code-fg">
            {`Hit #1 → 503 {"ok":false,"chaos":"failFirstN"}
Hit #2 → 503 {"ok":false,"chaos":"failFirstN"}
Hit #3 → 200 {"received":"{{request.body.id}}","hit":3}`}
          </pre>
        </div>
      );
    case 'inspect':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
            <span className="text-emerald-700">✔ valid Stripe-Signature</span>
            <span className="text-slate-400">SHA-256 · timingSafeEqual</span>
          </div>
          <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
            <p className="text-amber-700">~ data.object.amount: 999 → 1099</p>
            <p className="text-emerald-700">+ data.object.coupon: &quot;SAVE10&quot;</p>
            <p className="text-slate-500">authorization: &quot;[REDACTED]&quot;</p>
          </div>
        </div>
      );
    case 'rules':
      return (
        <div className="space-y-2 font-mono text-xs">
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
            <p className="text-slate-500">
              IF <span className="text-slate-800">body.type == invoice.payment_failed</span>
            </p>
            <p className="mt-1 text-slate-700">
              THEN notify Discord (<span className="text-indigo-600">{'{{vars.alert_url}}'}</span>)
              + forward
            </p>
          </div>
          <div className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
            <span className="text-slate-700">Job #19 · attempt 2/3</span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700">done</span>
          </div>
        </div>
      );
    case 'cli':
    default:
      return (
        <div className="space-y-2 font-mono text-xs">
          <pre className="overflow-x-auto rounded bg-code p-3 text-[11px] leading-relaxed text-code-fg">
            {`$ node cli/bin.js listen local-tunnel --forward :3000
Listening to .../hook/local-tunnel -> http://localhost:3000
POST /webhooks/stripe  200  11ms
GET  /webhooks/ping    204  4ms`}
          </pre>
        </div>
      );
  }
}

export default function HowItWorks({ onTryStep }) {
  const [activeId, setActiveId] = useState(STEPS[0].id);

  function selectStep(stepId) {
    setActiveId(stepId);
    const target = document.getElementById(`how-step-${stepId}`);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="mt-16 border-t border-slate-200 pt-14"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
          How it works
        </p>
        <h2
          id="how-it-works-title"
          className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          Your first webhook bin in 2 minutes
        </h2>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Six practical workflows from instant webhook capture to chaos testing, durable automation
          queues, and local tunneling.
        </p>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[220px_1fr] lg:items-start">
        <nav aria-label="Walkthrough steps" className="lg:sticky lg:top-6">
          <ol className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((step) => {
              const active = step.id === activeId;
              return (
                <li key={step.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => selectStep(step.id)}
                    aria-current={active ? 'step' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition ${
                      active
                        ? 'border border-slate-200 bg-white font-medium text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs ${
                        active ? 'text-indigo-600' : 'text-slate-400'
                      }`}
                    >
                      {step.number}
                    </span>
                    <span className="truncate">{step.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="space-y-8">
          {STEPS.map((step) => {
            const active = step.id === activeId;
            return (
              <article
                key={step.id}
                id={`how-step-${step.id}`}
                onMouseEnter={() => setActiveId(step.id)}
                className={`grid gap-5 rounded-xl border p-5 transition sm:grid-cols-[1fr_1.1fr] sm:items-center ${
                  active ? 'border-indigo-300 bg-white shadow-xs' : 'border-slate-200 bg-white/80'
                }`}
              >
                <div>
                  <p className="font-mono text-xs font-medium text-indigo-600">
                    Step {Number(step.number)}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.description}</p>
                  <button
                    type="button"
                    onClick={() => onTryStep?.(step.suggestedAlias)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    Try it <span aria-hidden="true">→</span>
                  </button>
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  <div className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2">
                    <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
                    <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
                    <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
                    <span className="ml-2 truncate font-mono text-[11px] text-slate-500">
                      {step.previewTitle}
                    </span>
                  </div>
                  <div className="p-3">
                    <StepPreview step={step} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
