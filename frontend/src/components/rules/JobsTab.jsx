// Why: durable queue job list for M11 with status filtering and manual retry for dead jobs.
import Button from '../common/Button.jsx';

const STATUS_BADGE = {
  pending: 'bg-amber-100 text-amber-800',
  running: 'bg-indigo-100 text-indigo-700',
  done: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  dead: 'bg-red-100 text-red-800',
};

export default function JobsTab({ jobs, statusFilter, onFilterChange, onRefresh, onRetry }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <select
          aria-label="Filter jobs by status"
          value={statusFilter}
          onChange={(e) => onFilterChange(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="running">Running</option>
          <option value="done">Done</option>
          <option value="dead">Dead</option>
        </select>
        <Button variant="secondary" onClick={() => onRefresh(statusFilter)}>
          Refresh
        </Button>
      </div>

      {jobs.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">No queued jobs yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
          {jobs.map((job) => (
            <li key={job.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                      STATUS_BADGE[job.status] ?? 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {job.status}
                  </span>
                  <span className="truncate font-medium">{job.ruleName || job.ruleId}</span>
                  <span className="font-mono text-xs text-slate-500">{job.actionType}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  Attempts: {job.attempts} / {job.maxRetries + 1}
                  {job.lastError ? ` · ${job.lastError}` : ''}
                </p>
              </div>
              {(job.status === 'dead' || job.status === 'failed') && (
                <Button variant="secondary" onClick={() => onRetry(job.id)}>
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
