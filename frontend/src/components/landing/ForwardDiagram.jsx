// Why: shows where a captured webhook can go next (inbox, localhost via the CLI, rule actions)
// as a three-in, one-hub, three-out diagram with pulses running along the lines.
const SOURCES = ['Stripe', 'GitHub', 'curl or your backend'];
const LANES = [
  { title: 'Inbox', detail: 'streamed live over SSE' },
  { title: 'localhost:3000', detail: 'hooksmith CLI listen --forward' },
  { title: 'Rule actions', detail: 'forward · HTTP call · Slack · Discord' },
];

function Node({ title, detail, strong = false }) {
  return (
    <div
      className={`rounded-[var(--radius-panel)] border px-4 py-3 ${
        strong ? 'border-border-strong bg-accent text-on-accent' : 'border-border bg-surface'
      }`}
    >
      <p className={`text-sm font-semibold ${strong ? '' : 'text-fg'}`}>{title}</p>
      {detail && (
        <p className={`mt-0.5 font-mono text-xs ${strong ? 'opacity-75' : 'text-muted'}`}>
          {detail}
        </p>
      )}
    </div>
  );
}

// Three lines meeting at the middle of one side; `fan="in"` converges, `fan="out"` diverges.
function Connector({ fan }) {
  const ys = [16.7, 50, 83.3];
  return (
    <svg
      className="hidden h-full w-full md:block"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {ys.map((y) => {
        const d =
          fan === 'in' ? `M0 ${y} C 50 ${y}, 50 50, 100 50` : `M0 50 C 50 50, 50 ${y}, 100 ${y}`;
        return (
          <g key={y}>
            <path
              d={d}
              fill="none"
              stroke="var(--color-border-strong)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={d}
              fill="none"
              stroke="var(--color-fg)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              pathLength="100"
              className="hs-pulse"
            />
          </g>
        );
      })}
    </svg>
  );
}

export default function ForwardDiagram() {
  return (
    <div
      className="grid gap-3 md:grid-cols-[1fr_72px_1fr_72px_1fr] md:items-stretch md:gap-0"
      role="img"
      aria-label="Stripe, GitHub and curl send to Hooksmith, which streams to the inbox, forwards to localhost through the CLI and runs rule actions"
    >
      <div className="grid gap-3">
        {SOURCES.map((s) => (
          <Node key={s} title={s} detail="POST /hook/stripe-test" />
        ))}
      </div>
      <Connector fan="in" />
      <div className="flex items-center">
        <div className="w-full">
          <Node strong title="Hooksmith" detail="capture · respond · queue" />
        </div>
      </div>
      <Connector fan="out" />
      <div className="grid gap-3">
        {LANES.map((l) => (
          <Node key={l.title} title={l.title} detail={l.detail} />
        ))}
      </div>
    </div>
  );
}
