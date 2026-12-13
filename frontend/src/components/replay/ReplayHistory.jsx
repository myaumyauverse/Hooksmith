// Why: past replay history entries, newest first, rendered with semantic StatusPill badges.
import { formatRelativeTime } from '../../lib/format.js';
import { StatusPill } from '../common/Badge.jsx';

export function outcomeTone(status, error) {
  if (error || status == null || status >= 500) return 'err';
  if (status >= 300) return 'warn';
  return 'ok';
}

export function outcomeColor(status, error) {
  const tone = outcomeTone(status, error);
  if (tone === 'err') return 'bg-err-bg text-err';
  if (tone === 'warn') return 'bg-warn-bg text-warn';
  return 'bg-ok-bg text-ok';
}

export function OutcomeBadge({ status, error }) {
  return <StatusPill tone={outcomeTone(status, error)}>{error ?? status}</StatusPill>;
}

export default function ReplayHistory({ history = [], now = Date.now() }) {
  if (history.length === 0) {
    return <p className="text-sm text-muted">No replays yet.</p>;
  }
  const newestFirst = [...history].reverse();
  return (
    <ol
      aria-label="Replay history"
      className="divide-y divide-border rounded-[var(--radius-panel)] border border-border bg-surface text-sm"
    >
      {newestFirst.map((entry, i) => (
        <li key={`${entry.replayedAt}-${i}`} className="px-3 py-2.5">
          <details>
            <summary className="flex cursor-pointer items-center gap-2">
              <OutcomeBadge status={entry.status} error={entry.error} />
              <span className="font-mono text-xs break-all text-fg">{entry.targetUrl}</span>
              <span className="ml-auto shrink-0 font-mono text-xs text-muted">
                {entry.latencyMs != null ? `${entry.latencyMs} ms · ` : ''}
                {formatRelativeTime(entry.replayedAt, now)}
              </span>
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded-[var(--radius-control)] border border-border bg-code p-2.5 font-mono text-xs whitespace-pre-wrap text-code-fg">
              {entry.responseSnippet || '(empty response)'}
            </pre>
          </details>
        </li>
      ))}
    </ol>
  );
}
