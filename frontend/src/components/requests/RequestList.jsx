import RequestRow from './RequestRow.jsx';
import EmptyState from '../common/EmptyState.jsx';
import Spinner from '../common/Spinner.jsx';

export default function RequestList({ requests, loading, error, selectedId, onSelect, hookUrl }) {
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
    <ul aria-label="Captured requests" className="divide-y divide-slate-100">
      {requests.map((r) => (
        <RequestRow key={r.id} request={r} selected={r.id === selectedId} onSelect={onSelect} />
      ))}
    </ul>
  );
}
