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
      className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-3"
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
          <span className="text-red-600">{CHAOS_LABEL[request.chaosReason] ?? 'triggered'}</span>
        ) : (
          'not triggered'
        )}
      </Row>
      {request.redacted && <Row label="Privacy">values redacted at ingest</Row>}
      <Row label="User agent">{request.userAgent || request.headers?.['user-agent'] || 'none'}</Row>
      {Array.isArray(request.actionResults) && request.actionResults.length > 0 && (
        <div className="col-span-full border-t border-slate-100 pt-2">
          <dt className="text-xs text-slate-500">Automation actions</dt>
          <dd className="mt-1 flex flex-wrap gap-1.5">
            {request.actionResults.map((a, i) => (
              <span
                key={`${a.ruleId}-${i}`}
                className={`rounded px-1.5 py-0.5 font-mono text-xs ${
                  a.error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                }`}
                title={a.error || `${a.latencyMs ?? 0} ms`}
              >
                {a.actionType}: {a.error ? a.error : `${a.status} (${a.latencyMs ?? 0}ms)`}
              </span>
            ))}
          </dd>
        </div>
      )}
    </dl>
  );
}
