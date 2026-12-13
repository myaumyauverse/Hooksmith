// Why: single history row showing MethodBadge, path, StatusPill, latency, size, relative time, and unread dot.
import { useEffect, useRef } from 'react';
import { formatBytes, formatRelativeTime } from '../../lib/format.js';
import { MethodBadge, StatusPill } from '../common/Badge.jsx';
import ForwardBadge from '../forward/ForwardBadge.jsx';
import SignatureBadge from './SignatureBadge.jsx';

/** Extracts a readable provider event name (Stripe, GitHub, Shopify, Razorpay) when present. */
export function extractEventLabel(request = {}) {
  const headers = request.headers ?? {};
  const body = request.parsedBody;
  if (typeof headers['x-github-event'] === 'string' && headers['x-github-event']) {
    return headers['x-github-event'];
  }
  if (typeof headers['x-shopify-topic'] === 'string' && headers['x-shopify-topic']) {
    return headers['x-shopify-topic'];
  }
  if (body && typeof body === 'object') {
    if (typeof body.type === 'string' && body.type) return body.type;
    if (typeof body.event === 'string' && body.event) return body.event;
  }
  return null;
}

/** What the catcher answered: pending countdown, chaos drop, status pill, or normal reply. */
export function ResponseBadge({ request, now = Date.now() }) {
  if (request.pending) {
    const leftMs = request.pendingUntil ? new Date(request.pendingUntil).getTime() - now : 0;
    const leftSec = request.pendingUntil ? Math.max(0, Math.ceil(leftMs / 1000)) : null;
    return (
      <StatusPill tone="warn" dot title="Connection held open waiting for a manual response">
        {leftSec !== null ? `pending · ${leftSec}s` : 'pending'}
      </StatusPill>
    );
  }
  if (request.chaosReason === 'drop') {
    return (
      <StatusPill tone="err" title="Chaos: connection dropped">
        dropped
      </StatusPill>
    );
  }
  if (request.responseStatus == null) return null;
  const chaos = request.chaosTriggered;
  const failed = request.responseStatus >= 400;
  const tone = chaos ? 'warn' : failed ? 'err' : request.responseStatus < 300 ? 'ok' : 'info';
  const why = request.chaosReason === 'failFirstN' ? 'fail first N' : 'failure rate';
  return (
    <StatusPill tone={tone} title={chaos ? `Chaos: ${why}` : 'Response status sent'}>
      {chaos ? `chaos ${request.responseStatus}` : `→ ${request.responseStatus}`}
    </StatusPill>
  );
}

export default function RequestRow({
  request,
  now,
  selected,
  unread = false,
  forwarded,
  onSelect,
}) {
  const ref = useRef(null);
  const eventLabel = extractEventLabel(request);
  // Keep the keyboard selection visible (j/k can move it off screen). jsdom has no scrollIntoView.
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  return (
    <li className="hs-animate-in">
      <button
        ref={ref}
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(request.id)}
        className={`flex w-full flex-col gap-1.5 border-l-2 px-3 py-2.5 text-left transition-colors duration-150 ${
          selected ? 'border-accent bg-accent-tint' : 'border-transparent hover:bg-surface-2'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {unread && (
            <span aria-label="unread" className="h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" />
          )}
          <MethodBadge method={request.method} />
          <span
            className={`min-w-0 truncate font-mono text-sm text-fg ${unread ? 'font-semibold' : ''}`}
          >
            {request.path}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <SignatureBadge signature={request.signature} />
            <ResponseBadge request={request} now={now} />
            <ForwardBadge result={forwarded} />
            <span className="font-mono text-xs text-muted">#{request.seq}</span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted">
          {eventLabel && (
            <>
              <span className="max-w-[180px] truncate text-fg/85" title={eventLabel}>
                {eventLabel}
              </span>
              <span>·</span>
            </>
          )}
          {request.pinned && (
            <span className="font-medium text-warn" title="Pinned: kept past cap and expiry">
              pinned
            </span>
          )}
          <span>{formatRelativeTime(request.receivedAt, now)}</span>
          <span>·</span>
          <span>{formatBytes(request.sizeBytes)}</span>
          {request.responseLatencyMs != null && (
            <>
              <span>·</span>
              <span>{request.responseLatencyMs}ms</span>
            </>
          )}
          {request.redacted && <span title="Some values were redacted at ingest">· redacted</span>}
          {request.note && <span title={request.note}>· note</span>}
          {request.tags?.slice(0, 3).map((t) => (
            <span
              key={t}
              className="rounded-[var(--radius-control)] border border-border bg-surface-2 px-1 text-fg"
            >
              {t}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}
