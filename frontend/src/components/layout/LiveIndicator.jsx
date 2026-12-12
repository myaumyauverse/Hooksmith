// Why: says whether the inbox updates instantly (live stream) or every few seconds (polling fallback),
// so a slower inbox behind a proxy that blocks event streams is explained instead of looking broken.
const MODES = {
  connecting: { label: 'Connecting', dot: 'bg-slate-300', title: 'Connecting to live updates' },
  live: { label: 'Live', dot: 'bg-emerald-500', title: 'New requests appear instantly' },
  polling: {
    label: 'Polling',
    dot: 'bg-amber-400',
    title: 'Live updates are unavailable, checking for new requests every 2 seconds',
  },
};

export default function LiveIndicator({ mode }) {
  const { label, dot, title } = MODES[mode] ?? MODES.connecting;
  return (
    <span
      data-testid="live-indicator"
      title={title}
      className="inline-flex items-center gap-1.5 text-xs text-slate-600"
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
