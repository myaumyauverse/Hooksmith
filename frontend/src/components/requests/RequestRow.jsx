import { useEffect, useRef } from 'react';
import { methodColor } from '../../lib/methodColors.js';
import { formatBytes, formatRelativeTime } from '../../lib/format.js';
import Badge from '../common/Badge.jsx';
import SignatureBadge from './SignatureBadge.jsx';
import ForwardBadge from '../forward/ForwardBadge.jsx';

/** What the catcher answered: a pending hold timer, status, chaos failure, or dropped connection. */
export function ResponseBadge({ request, now = Date.now() }) {
  if (request.pending) {
    const leftMs = request.pendingUntil ? new Date(request.pendingUntil).getTime() - now : 0;
    const leftSec = request.pendingUntil ? Math.max(0, Math.ceil(leftMs / 1000)) : null;
    return (
      <Badge
        className="bg-amber-100 text-amber-800"
        title="Connection held open waiting for a manual response"
      >
        {leftSec !== null ? `pending · ${leftSec}s` : 'pending'}
      </Badge>
    );
  }
  if (request.chaosReason === 'drop') {
    return (
      <Badge className="bg-red-100 text-red-700" title="Chaos: connection dropped">
        dropped
      </Badge>
    );
  }
  if (request.responseStatus == null) return null;
  const chaos = request.chaosTriggered;
  const failed = request.responseStatus >= 400;
  const color = chaos
    ? 'bg-amber-100 text-amber-800'
    : failed
      ? 'bg-red-50 text-red-700'
      : 'bg-slate-100 text-slate-600';
  const why = request.chaosReason === 'failFirstN' ? 'fail first N' : 'failure rate';
  return (
    <Badge className={color} title={chaos ? `Chaos: ${why}` : 'Response status sent'}>
      {chaos ? `chaos ${request.responseStatus}` : `→ ${request.responseStatus}`}
    </Badge>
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
  // Keep the keyboard selection visible (j/k can move it off screen). jsdom has no scrollIntoView.
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  return (
    <li>
      <button
        ref={ref}
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(request.id)}
        className={`flex w-full flex-col gap-1 border-l-2 px-3 py-2 text-left hover:bg-slate-50 ${
          selected ? 'border-indigo-600 bg-indigo-50' : 'border-transparent'
        }`}
      >
        <span className="flex items-center gap-2">
          {unread && (
            <span aria-label="unread" className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
          )}
          <Badge className={methodColor(request.method)}>{request.method}</Badge>
          <span className={`truncate font-mono text-sm ${unread ? 'font-semibold' : ''}`}>
            {request.path}
          </span>
          <span className="ml-auto flex items-center gap-2">
            <SignatureBadge signature={request.signature} />
            <ResponseBadge request={request} now={now} />
            <ForwardBadge result={forwarded} />
            <span className="text-xs text-slate-400">#{request.seq}</span>
          </span>
        </span>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {request.pinned && (
            <span className="font-medium text-amber-700" title="Pinned: kept past cap and expiry">
              pinned
            </span>
          )}
          <span>{formatRelativeTime(request.receivedAt, now)}</span>
          <span>·</span>
          <span>{formatBytes(request.sizeBytes)}</span>
          {request.redacted && (
            <span title="Some values were redacted at ingest" className="text-slate-400">
              · redacted
            </span>
          )}
          {request.note && (
            <span title={request.note} className="text-slate-400">
              · note
            </span>
          )}
          {request.tags?.slice(0, 3).map((t) => (
            <span key={t} className="rounded bg-slate-100 px-1 text-slate-600">
              {t}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}
