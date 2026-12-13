import { useMemo, useRef, useState } from 'react';
import RequestRow from './RequestRow.jsx';
import EmptyState from '../common/EmptyState.jsx';
import { RequestListSkeleton } from '../common/Skeleton.jsx';
import { useNow } from '../../hooks/useNow.js';
import { useListKeyboard } from '../../hooks/useListKeyboard.js';
import { matchesQuickFilter } from '../../lib/quickFilter.js';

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
  const filterRef = useRef(null);
  const shown = useMemo(
    () => requests.filter((r) => matchesQuickFilter(r, query)),
    [requests, query],
  );
  const ids = useMemo(() => shown.map((r) => r.id), [shown]);
  useListKeyboard({ ids, selectedId, onSelect, filterRef });

  if (loading) {
    return <RequestListSkeleton />;
  }
  if (error && requests.length === 0) {
    return (
      <EmptyState title="Could not load requests">
        <span role="alert">{error.message}</span>
      </EmptyState>
    );
  }
  if (requests.length === 0 && searching) {
    return (
      <EmptyState title="No requests match this search">
        Change the filters or clear the search.
      </EmptyState>
    );
  }
  if (requests.length === 0) {
    return (
      <EmptyState title="Waiting for the first request">
        Send anything to <code className="font-mono break-all">{hookUrl}</code>. Snippets are on the
        right.
      </EmptyState>
    );
  }
  return (
    <>
      {error && (
        <p
          role="alert"
          title={error.message}
          className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          {error.status === 404
            ? 'This bin no longer exists. Updates have stopped.'
            : 'Connection lost, retrying…'}
        </p>
      )}
      {/* Live is the normal case and needs no label; only the slower fallback is worth a word. */}
      {mode === 'polling' && !error && (
        <p
          title="Live updates are not available on this connection"
          className="border-b border-slate-100 px-3 py-1.5 text-xs text-slate-500"
        >
          Updates every few seconds
        </p>
      )}
      <div className="border-b border-slate-100 p-2">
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
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        />
        <p className="sr-only">Press j and k to move through requests, slash to filter.</p>
      </div>
      {shown.length === 0 ? (
        <p className="px-3 py-4 text-sm text-slate-500">No requests match “{query}”.</p>
      ) : (
        <ul aria-label="Captured requests" className="divide-y divide-slate-100">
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
