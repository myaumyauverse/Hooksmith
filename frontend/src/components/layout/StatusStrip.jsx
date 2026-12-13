// Why: compact mono bottom/sub-header status bar explaining live connection, retention, chaos, delay,
// hold timers, and forwarding state at a glance. Only the connection mode uses aria-live.
import { StatusPill } from '../common/Badge.jsx';

const MODE = {
  live: ['ok', 'Live'],
  polling: ['warn', 'Polling'],
  connecting: ['neutral', 'Connecting'],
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
    <span data-testid={testId} className="inline-flex items-center gap-1.5">
      <span className="text-muted">{label}</span>
      <span className="font-medium text-fg">{children}</span>
    </span>
  );
}

export default function StatusStrip({ mode, count, bin, canManage, forwardEnabled = false }) {
  const [tone, label] = MODE[mode] ?? MODE.connecting;
  const chaos = chaosSummary(bin.chaos);
  const delay = bin.response?.delayMs ?? 0;
  const listenSeconds = bin.response?.listenSeconds ?? 0;
  const maxReqs = bin.retention?.maxRequests;
  const ttl = bin.retention?.ttl;

  return (
    <section
      aria-label="Bin status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface-2/70 px-4 py-1.5 font-mono text-xs sm:px-5"
    >
      <span data-testid="status-mode" aria-live="polite" className="inline-flex items-center">
        <StatusPill tone={tone} dot>
          {label}
        </StatusPill>
      </span>
      <Item label="Requests" testId="status-count">
        {count}
        {maxReqs ? `/${maxReqs}` : ''}
      </Item>
      <Item label="Replies" testId="status-response">
        {bin.response?.status ?? 200}
      </Item>
      <Item label="Chaos" testId="status-chaos">
        {chaos ? <span className="text-err">{chaos}</span> : 'off'}
      </Item>
      <Item label="Delay" testId="status-delay">
        {delay > 0 ? `${(delay / 1000).toFixed(delay % 1000 ? 1 : 0)}s` : 'none'}
      </Item>
      {listenSeconds > 0 && (
        <Item label="Hold" testId="status-hold">
          <span className="text-warn">{listenSeconds}s</span>
        </Item>
      )}
      {ttl && (
        <Item label="TTL" testId="status-ttl">
          {ttl}
        </Item>
      )}
      {forwardEnabled && <StatusPill tone="info">Forward on</StatusPill>}
      {!canManage && (
        <span className="ml-auto text-muted">
          <StatusPill tone="neutral">View only</StatusPill>
        </span>
      )}
    </section>
  );
}
