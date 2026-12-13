// Why: the bin's current behaviour in one line, so a surprising reply (a 500, a 5s wait) is explained
// before anyone opens the settings. Only the connection mode is a live region: making the whole
// strip one would make a screen reader read every field again each time a webhook arrives.
const MODE = {
  live: ['bg-emerald-500', 'Live'],
  polling: ['bg-amber-500', 'Polling'],
  connecting: ['bg-slate-400', 'Connecting'],
};

export function chaosSummary(chaos = {}) {
  const parts = [];
  if (chaos.failFirstN > 0) parts.push(`first ${chaos.failFirstN} fail`);
  if (chaos.failRatePct > 0) parts.push(`${chaos.failRatePct}% fail`);
  if (chaos.dropConnection) parts.push('drop');
  return parts.length ? parts.join(', ') : null;
}

function Item({ label, children, testId }) {
  return (
    <span data-testid={testId} className="flex items-center gap-1.5">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-700">{children}</span>
    </span>
  );
}

export default function StatusStrip({ mode, count, bin, canManage }) {
  const [dot, label] = MODE[mode] ?? MODE.connecting;
  const chaos = chaosSummary(bin.chaos);
  const delay = bin.response?.delayMs ?? 0;
  const listenSeconds = bin.response?.listenSeconds ?? 0;
  return (
    <section
      aria-label="Bin status"
      className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-xs"
    >
      <span data-testid="status-mode" aria-live="polite" className="flex items-center gap-1.5">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
        {label}
      </span>
      <Item label="Requests" testId="status-count">
        {count}
      </Item>
      <Item label="Replies" testId="status-response">
        {bin.response?.status ?? 200}
      </Item>
      <Item label="Chaos" testId="status-chaos">
        {chaos ? <span className="text-red-600">{chaos}</span> : 'off'}
      </Item>
      <Item label="Delay" testId="status-delay">
        {delay > 0 ? `${(delay / 1000).toFixed(delay % 1000 ? 1 : 0)}s` : 'none'}
      </Item>
      {listenSeconds > 0 && (
        <Item label="Hold" testId="status-hold">
          <span className="text-amber-700">{listenSeconds}s</span>
        </Item>
      )}
      {!canManage && <span className="ml-auto text-slate-500">View only</span>}
    </section>
  );
}
