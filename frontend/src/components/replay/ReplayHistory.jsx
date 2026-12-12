import { formatRelativeTime } from '../../lib/format.js';
import Badge from '../common/Badge.jsx';

/** Colour for a replay outcome: green 2xx, amber 3xx/4xx, red 5xx or no answer. */
export function outcomeColor(status, error) {
  if (error || status == null || status >= 500) return 'bg-red-100 text-red-700';
  if (status >= 300) return 'bg-amber-100 text-amber-800';
  return 'bg-emerald-100 text-emerald-800';
}

export function OutcomeBadge({ status, error }) {
  return <Badge className={outcomeColor(status, error)}>{error ?? status}</Badge>;
}

/** Past replays of one request, newest first. Snippets are rendered as text. */
export default function ReplayHistory({ history = [], now = Date.now() }) {
  if (history.length === 0) {
    return <p className="text-sm text-slate-500">No replays yet.</p>;
  }
  const newestFirst = [...history].reverse();
  return (
    <ol aria-label="Replay history" className="divide-y divide-slate-100 text-sm">
      {newestFirst.map((entry, i) => (
        <li key={`${entry.replayedAt}-${i}`} className="py-2">
          <details>
            <summary className="flex cursor-pointer items-center gap-2">
              <OutcomeBadge status={entry.status} error={entry.error} />
              <span className="font-mono text-xs break-all text-slate-700">{entry.targetUrl}</span>
              <span className="ml-auto shrink-0 text-xs text-slate-400">
                {entry.latencyMs != null ? `${entry.latencyMs} ms · ` : ''}
                {formatRelativeTime(entry.replayedAt, now)}
              </span>
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-50 p-2 text-xs whitespace-pre-wrap">
              {entry.responseSnippet || '(empty response)'}
            </pre>
          </details>
        </li>
      ))}
    </ol>
  );
}
