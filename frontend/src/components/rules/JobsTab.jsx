// Why: durable queue job list for M11 with status filtering and manual retry for dead jobs.
import { StatusPill } from '../common/Badge.jsx';
import Button from '../common/Button.jsx';

const STATUS_TONE = {
  pending: 'warn',
  running: 'info',
  done: 'ok',
  failed: 'err',
  dead: 'err',
};

export default function JobsTab({ jobs, statusFilter, onFilterChange, onRefresh, onRetry }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <select
          aria-label="Filter jobs by status"
          value={statusFilter}
          onChange={(e) => onFilterChange(e.target.value)}
          className="rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 text-sm text-fg focus:border-accent focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="running">Running</option>
          <option value="done">Done</option>
          <option value="dead">Dead</option>
        </select>
        <Button variant="secondary" size="sm" onClick={() => onRefresh(statusFilter)}>
          Refresh
        </Button>
      </div>

      {jobs.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">No queued jobs yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-[var(--radius-panel)] border border-border bg-surface">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <StatusPill tone={STATUS_TONE[job.status] ?? 'neutral'}>{job.status}</StatusPill>
                  <span className="truncate font-medium text-fg">{job.ruleName || job.ruleId}</span>
                  <span className="font-mono text-xs text-muted">{job.actionType}</span>
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-muted">
                  Attempts: {job.attempts} / {job.maxRetries + 1}
                  {job.lastError ? ` · ${job.lastError}` : ''}
                </p>
              </div>
              {(job.status === 'dead' || job.status === 'failed') && (
                <Button variant="secondary" size="sm" onClick={() => onRetry(job.id)}>
                  Retry
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
