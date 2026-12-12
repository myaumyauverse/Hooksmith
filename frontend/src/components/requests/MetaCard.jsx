// Why: the facts about one request at a glance: where it came from, what it was, what we answered.
import { formatBytes } from '../../lib/format.js';

const CHAOS_LABEL = {
  failFirstN: 'failed on purpose (first N)',
  failRate: 'failed on purpose (failure rate)',
  drop: 'connection dropped',
};

function Row({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd
        className="truncate font-mono text-sm"
        title={typeof children === 'string' ? children : undefined}
      >
        {children}
      </dd>
    </div>
  );
}

export default function MetaCard({ request }) {
  const status = request.responseStatus;
  return (
    <dl
      aria-label="Request details"
      className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <Row label="From IP">{request.ip || 'unknown'}</Row>
      <Row label="Size">{formatBytes(request.sizeBytes)}</Row>
      <Row label="Content type">{request.contentType || 'none'}</Row>
      <Row label="Response sent">
        {status
          ? `${status}${request.responseLatencyMs != null ? ` in ${request.responseLatencyMs} ms` : ''}`
          : 'none'}
      </Row>
      <Row label="Chaos">
        {request.chaosTriggered ? (
          <span className="text-red-600 dark:text-red-400">
            {CHAOS_LABEL[request.chaosReason] ?? 'triggered'}
          </span>
        ) : (
          'not triggered'
        )}
      </Row>
      <Row label="User agent">{request.userAgent || request.headers?.['user-agent'] || 'none'}</Row>
    </dl>
  );
}
