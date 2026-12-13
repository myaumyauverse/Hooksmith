// Why: metadata summary panel for one request: origin IP, size, type, response outcome, chaos, actions.
import { formatBytes } from '../../lib/format.js';
import { StatusPill } from '../common/Badge.jsx';
import Panel from '../common/Panel.jsx';

const CHAOS_LABEL = {
  failFirstN: 'failed on purpose (first N)',
  failRate: 'failed on purpose (failure rate)',
  drop: 'connection dropped',
};

function Row({ label, children }) {
  return (
    <div className="inline-flex min-w-0 items-baseline gap-1.5">
      <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</dt>
      <dd
        className="max-w-[220px] truncate font-mono text-xs text-fg"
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
    <Panel className="bg-surface-2/40 px-3 py-2">
      <dl aria-label="Request details" className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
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
            <span className="text-err">{CHAOS_LABEL[request.chaosReason] ?? 'triggered'}</span>
          ) : (
            'not triggered'
          )}
        </Row>
        {request.redacted && <Row label="Privacy">values redacted at ingest</Row>}
        <Row label="User agent">
          {request.userAgent || request.headers?.['user-agent'] || 'none'}
        </Row>
        {Array.isArray(request.actionResults) && request.actionResults.length > 0 && (
          <div className="col-span-full border-t border-border pt-2.5">
            <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
              Automation actions
            </dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {request.actionResults.map((a, i) => (
                <StatusPill
                  key={`${a.ruleId}-${i}`}
                  tone={a.error ? 'err' : 'ok'}
                  title={a.error || `${a.latencyMs ?? 0} ms`}
                >
                  {a.actionType}: {a.error ? a.error : `${a.status} (${a.latencyMs ?? 0}ms)`}
                </StatusPill>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </Panel>
  );
}
