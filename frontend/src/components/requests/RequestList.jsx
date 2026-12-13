// Why: captured requests pane with quick-filter chips, / filter shortcut, j/k keyboard nav, and live rows.
import { useMemo, useRef, useState } from 'react';
import { useListKeyboard } from '../../hooks/useListKeyboard.js';
import { useNow } from '../../hooks/useNow.js';
import { matchesQuickFilter } from '../../lib/quickFilter.js';
import EmptyState from '../common/EmptyState.jsx';
import { RequestListSkeleton } from '../common/Skeleton.jsx';
import RequestRow from './RequestRow.jsx';

const CHIPS = [
  { id: 'all', label: 'All', matches: () => true },
  {
    id: '2xx',
    label: '2xx',
    matches: (r) => r.responseStatus >= 200 && r.responseStatus < 300,
  },
  { id: '4xx5xx', label: '4xx/5xx', matches: (r) => r.responseStatus >= 400 },
  { id: 'pending', label: 'Pending', matches: (r) => Boolean(r.pending) },
  { id: 'GET', label: 'GET', matches: (r) => String(r.method).toUpperCase() === 'GET' },
  { id: 'POST', label: 'POST', matches: (r) => String(r.method).toUpperCase() === 'POST' },
];

export default function RequestList({
  requests,
  loading,
  error,
  mode,
  searching = false,
  unreadIds,
  forwarded,
  selectedId,
  onSelect,
  hookUrl,
}) {
  const hasPending = requests.some((r) => r.pending);
  const now = useNow(hasPending ? 1000 : 30_000);
  const [query, setQuery] = useState('');
  const [chipId, setChipId] = useState('all');
  const filterRef = useRef(null);

  const activeChip = CHIPS.find((c) => c.id === chipId) ?? CHIPS[0];
  const shown = useMemo(
    () => requests.filter((r) => activeChip.matches(r) && matchesQuickFilter(r, query)),
    [requests, activeChip, query],
  );
  const ids = useMemo(() => shown.map((r) => r.id), [shown]);
  useListKeyboard({ ids, selectedId, onSelect, filterRef });

  if (loading) {
    return <RequestListSkeleton />;
  }
  if (error && requests.length === 0) {
    return (
      <EmptyState title="Could not load requests" backdrop={false}>
        <span role="alert">{error.message}</span>
      </EmptyState>
    );
  }
  if (requests.length === 0 && searching) {
    return (
      <EmptyState title="No requests match this search" backdrop={false}>
        Change the filters or clear the search.
      </EmptyState>
    );
  }
  if (requests.length === 0) {
    return (
      <EmptyState title="Waiting for the first request" backdrop={false}>
        Send anything to <code className="font-mono break-all text-fg">{hookUrl}</code>. Snippets
        are on the right.
      </EmptyState>
    );
  }

  return (
    <>
      {error && (
        <p
          role="alert"
          title={error.message}
          className="border-b border-warn-border bg-warn-bg px-3 py-2 text-xs text-warn"
        >
          {error.status === 404
            ? 'This bin no longer exists. Updates have stopped.'
            : 'Connection lost, retrying…'}
        </p>
      )}
      {mode === 'polling' && !error && (
        <p
          title="Live updates are not available on this connection"
          className="border-b border-border px-3 py-1.5 text-xs text-muted"
        >
          Updates every few seconds
        </p>
      )}
      <div className="space-y-2 border-b border-border bg-surface p-2.5">
        <div role="radiogroup" aria-label="Quick filters" className="flex flex-wrap gap-1">
          {CHIPS.map((chip) => {
            const active = chip.id === chipId;
            return (
              <button
                key={chip.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setChipId(chip.id)}
                className={`rounded-[var(--radius-control)] border px-2 py-0.5 font-mono text-[11px] transition-colors duration-150 ${
                  active
                    ? 'border-border-strong bg-surface-2 font-medium text-fg'
                    : 'border-transparent text-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
        <input
          ref={filterRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('');
              e.currentTarget.blur();
            }
          }}
          aria-label="Filter requests"
          placeholder="Filter: method, path, status  ( / )"
          className="w-full rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <p className="sr-only">Press j and k to move through requests, slash to filter.</p>
      </div>
      {shown.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted">
          No requests match {query ? `“${query}”` : activeChip.label}.
        </p>
      ) : (
        <ul aria-label="Captured requests" className="divide-y divide-border">
          {shown.map((r) => (
            <RequestRow
              key={r.id}
              request={r}
              now={now}
              selected={r.id === selectedId}
              unread={unreadIds?.has(r.id)}
              forwarded={forwarded?.[r.id]}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </>
  );
}
