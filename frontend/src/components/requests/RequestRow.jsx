import { useEffect, useRef } from 'react';
import { methodColor } from '../../lib/methodColors.js';
import { formatBytes, formatRelativeTime } from '../../lib/format.js';
import Badge from '../common/Badge.jsx';
import SignatureBadge from './SignatureBadge.jsx';

/** What the catcher answered: a status, a chaos failure, or a dropped connection. */
export function ResponseBadge({ request }) {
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

export default function RequestRow({ request, now, selected, onSelect }) {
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
        className={`flex w-full flex-col gap-1 border-l-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ${
          selected ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950' : 'border-transparent'
        }`}
      >
        <span className="flex items-center gap-2">
          <Badge className={methodColor(request.method)}>{request.method}</Badge>
          <span className="truncate font-mono text-sm">{request.path}</span>
          <span className="ml-auto flex items-center gap-2">
            <SignatureBadge signature={request.signature} />
            <ResponseBadge request={request} />
            <span className="text-xs text-slate-400">#{request.seq}</span>
          </span>
        </span>
        <span className="flex gap-2 text-xs text-slate-500">
          <span>{formatRelativeTime(request.receivedAt, now)}</span>
          <span>·</span>
          <span>{formatBytes(request.sizeBytes)}</span>
        </span>
      </button>
    </li>
  );
}
