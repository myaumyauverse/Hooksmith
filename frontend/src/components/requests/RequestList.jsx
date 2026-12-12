import RequestRow from './RequestRow.jsx';
import EmptyState from '../common/EmptyState.jsx';
import Spinner from '../common/Spinner.jsx';
import { useNow } from '../../hooks/useNow.js';

export default function RequestList({ requests, loading, error, selectedId, onSelect, hookUrl }) {
  const now = useNow();

  if (loading) {
    return (
      <div className="p-4">
        <Spinner label="Loading requests" />
      </div>
    );
  }
  if (error && requests.length === 0) {
    return (
      <EmptyState title="Could not load requests">
        <span role="alert">{error.message}</span>
      </EmptyState>
    );
  }
  if (requests.length === 0) {
    return (
      <EmptyState title="Waiting for the first request">
        Send anything to <code className="font-mono break-all">{hookUrl}</code> and it shows up
        here.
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
      <ul aria-label="Captured requests" className="divide-y divide-slate-100">
        {requests.map((r) => (
          <RequestRow
            key={r.id}
            request={r}
            now={now}
            selected={r.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </>
  );
}
