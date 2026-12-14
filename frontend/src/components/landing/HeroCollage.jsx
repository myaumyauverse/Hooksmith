// Why: the landing hero's middle column, three sets of real Hooksmith UI pieces (catch, answer, replay)
// crossfading every 2.8 s so a visitor sees the product's three jobs without scrolling.
import { useEffect, useState } from 'react';
import { MethodBadge, StatusPill } from '../common/Badge.jsx';

const SET_MS = 2800;

function Piece({ className = '', children }) {
  return (
    <div
      className={`rounded-[var(--radius-panel)] border border-border bg-surface shadow-[0_1px_0_var(--color-grid-line),0_12px_32px_-16px_rgba(0,0,0,0.35)] ${className}`}
    >
      {children}
    </div>
  );
}

function CatchSet() {
  return (
    <>
      <Piece className="hs-piece left-0 top-[6%] w-[78%] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-muted">inbox · stripe-test</span>
          <StatusPill tone="ok" dot>
            SSE live
          </StatusPill>
        </div>
        <ul className="mt-3 space-y-2 font-mono text-xs">
          <li className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-accent-tint px-2 py-1.5">
            <span className="flex items-center gap-2">
              <MethodBadge method="POST" />
              <span className="text-fg">invoice.payment_failed</span>
            </span>
            <span className="text-muted">12ms</span>
          </li>
          <li className="flex items-center justify-between gap-2 px-2 py-1.5">
            <span className="flex items-center gap-2">
              <MethodBadge method="POST" />
              <span className="text-fg">charge.succeeded</span>
            </span>
            <span className="text-muted">9ms</span>
          </li>
        </ul>
      </Piece>
      <Piece className="hs-piece right-0 top-[38%] w-[88%] overflow-hidden sm:w-[70%]">
        <pre className="bg-code p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap text-code-fg">
          <code>{`{
  "type": "invoice.payment_failed",
  "customer": "cus_Q9x41m",
  "amount_due": 4900
}`}</code>
        </pre>
      </Piece>
      <Piece className="hs-piece bottom-[12%] left-[6%] px-3 py-2">
        <StatusPill tone="ok" dot>
          Stripe signature valid
        </StatusPill>
      </Piece>
    </>
  );
}

function AnswerSet() {
  const rows = [
    ['Status', '503'],
    ['Delay', '1200 ms'],
    ['failFirstN', '2'],
  ];
  return (
    <>
      <Piece className="hs-piece right-0 top-[6%] w-[72%] p-3">
        <p className="font-mono text-xs text-muted">response · stripe-test</p>
        <dl className="mt-3 divide-y divide-border text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between py-1.5">
              <dt className="text-muted">{k}</dt>
              <dd className="font-mono text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      </Piece>
      <Piece className="hs-piece left-0 top-[46%] w-[66%] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-fg">Hold &amp; Respond</span>
          <StatusPill tone="warn">holding 14s</StatusPill>
        </div>
        <p className="mt-2 font-mono text-xs text-muted">
          POST /hook/stripe-test · waiting for you
        </p>
      </Piece>
      <Piece className="hs-piece bottom-[12%] right-[6%] px-3 py-2 font-mono text-xs">
        <span className="text-err">HTTP/1.1 503</span>
        <span className="text-muted"> · chaos 1/2</span>
      </Piece>
    </>
  );
}

function ReplaySet() {
  return (
    <>
      <Piece className="hs-piece left-0 top-[6%] w-[80%] overflow-hidden">
        <p className="border-b border-border px-3 py-2 font-mono text-xs text-muted">
          diff · #41 → #42
        </p>
        <pre className="p-3 font-mono text-xs leading-relaxed">
          <code>
            <span className="block text-muted">{'  "type": "charge.succeeded",'}</span>
            <span className="block bg-err-bg text-err">{'- "amount": 4900,'}</span>
            <span className="block bg-ok-bg text-ok">{'+ "amount": 5900,'}</span>
            <span className="block text-muted">{'  "currency": "usd"'}</span>
          </code>
        </pre>
      </Piece>
      <Piece className="hs-piece right-0 top-[50%] w-[74%] p-3">
        <p className="text-sm font-medium text-fg">Replay</p>
        <p className="mt-1 truncate font-mono text-xs text-muted">→ localhost:3000/webhooks</p>
        <div className="mt-2 flex gap-1.5">
          <StatusPill tone="ok">200 OK</StatusPill>
          <StatusPill tone="neutral">38ms</StatusPill>
        </div>
      </Piece>
    </>
  );
}

const SETS = [
  { id: 'catch', label: 'Catch', Set: CatchSet },
  { id: 'answer', label: 'Answer', Set: AnswerSet },
  { id: 'replay', label: 'Replay', Set: ReplaySet },
];

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export default function HeroCollage() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(prefersReducedMotion);

  useEffect(() => {
    if (paused) return undefined;
    const id = setInterval(() => setIndex((i) => (i + 1) % SETS.length), SET_MS);
    return () => clearInterval(id);
  }, [paused]);

  return (
    <div className="relative h-full min-h-[400px] w-full" aria-label="Hooksmith interface preview">
      {SETS.map(({ id, label, Set }, i) => (
        <div
          key={id}
          aria-hidden={i !== index}
          data-active={i === index}
          className="hs-collage-set absolute inset-0"
        >
          <span className="sr-only">{label}</span>
          <Set />
        </div>
      ))}
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        aria-label={paused ? 'Play preview' : 'Pause preview'}
        className="absolute -bottom-1 -right-1 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-surface text-fg transition-transform duration-150 hover:-translate-y-px active:translate-y-px"
      >
        {paused ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 1.5v9l7-4.5z" fill="currentColor" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 1.5h2v9H3zM7 1.5h2v9H7z" fill="currentColor" />
          </svg>
        )}
      </button>
    </div>
  );
}
