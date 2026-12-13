// Why: manages M11 automation rules, durable queue jobs, and masked per-bin variables.
import { useState } from 'react';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';
import JobsTab from './JobsTab.jsx';
import RuleEditor from './RuleEditor.jsx';
import VarsTab from './VarsTab.jsx';

const TABS = ['Rules', 'Jobs', 'Variables'];

export default function RulesModal({ rulesState, onClose, onNotice }) {
  const [tab, setTab] = useState('Rules');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function handleCreate(input) {
    await rulesState.addRule(input);
    setAdding(false);
    onNotice?.('Rule created');
  }

  async function handleUpdate(ruleId, input) {
    await rulesState.saveRule(ruleId, input);
    setEditingId(null);
    onNotice?.('Rule saved');
  }

  // Row actions report failures instead of rejecting into the void (onClick ignores promises).
  async function runRowAction(ruleId, fn, success) {
    setBusyId(ruleId);
    try {
      const res = await fn();
      if (success) onNotice?.(success(res));
    } catch (err) {
      onNotice?.(err.message || 'Something went wrong', 'error');
    } finally {
      setBusyId(null);
    }
  }

  const handleRerun = (ruleId) =>
    runRowAction(
      ruleId,
      () => rulesState.rerun(ruleId, { all: true }),
      (res) => `Re-run matched ${res.matched} request(s), enqueued ${res.enqueued} job(s)`,
    );

  const handleDelete = (rule) => {
    if (!window.confirm(`Delete rule "${rule.name}"? Its pending jobs are cancelled.`)) return;
    runRowAction(
      rule.id,
      () => rulesState.removeRule(rule.id),
      () => 'Rule deleted',
    );
  };

  return (
    <Modal
      layout="sheet"
      title="Automation rules & queue"
      description="Run conditional respond, forward, HTTP, or alert actions on matching webhooks."
      onClose={onClose}
      footer={
        <>
          <span className="font-mono text-xs text-muted">
            {rulesState.rules.length} rules · {rulesState.jobs.length} jobs
          </span>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div role="tablist" className="mb-4 flex gap-1 border-b border-border">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === name ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            {name}
            {name === 'Rules' && (
              <span className="ml-1.5 font-mono text-xs text-muted">{rulesState.rules.length}</span>
            )}
            {name === 'Jobs' && (
              <span className="ml-1.5 font-mono text-xs text-muted">{rulesState.jobs.length}</span>
            )}
          </button>
        ))}
      </div>

      {rulesState.error && (
        <p
          role="alert"
          className="mb-3 rounded-[var(--radius-control)] border border-err-border bg-err-bg px-3 py-2 text-sm text-err"
        >
          {rulesState.error}
        </p>
      )}

      {tab === 'Rules' && (
        <div className="space-y-3">
          {!adding && !editingId && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setAdding(true)}>
                New rule
              </Button>
            </div>
          )}

          {adding && (
            <RuleEditor
              templates={rulesState.templates}
              onSave={handleCreate}
              onCancel={() => setAdding(false)}
            />
          )}

          {rulesState.loading ? (
            <p className="text-sm text-muted">Loading rules…</p>
          ) : rulesState.rules.length === 0 && !adding ? (
            <p className="py-4 text-center text-sm text-muted">
              No automation rules yet. Create one to respond, forward, or notify automatically.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-[var(--radius-panel)] border border-border bg-surface">
              {rulesState.rules.map((rule) =>
                editingId === rule.id ? (
                  <li key={rule.id} className="p-2">
                    <RuleEditor
                      initial={rule}
                      onSave={(input) => handleUpdate(rule.id, input)}
                      onCancel={() => setEditingId(null)}
                    />
                  </li>
                ) : (
                  <li key={rule.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-accent"
                          aria-label={`Toggle ${rule.name}`}
                          checked={rule.enabled !== false}
                          disabled={busyId === rule.id}
                          onChange={(e) =>
                            runRowAction(rule.id, () =>
                              rulesState.toggleRule(rule.id, e.target.checked),
                            )
                          }
                        />
                        <span className="truncate text-sm font-medium text-fg">{rule.name}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {rule.conditions?.length ?? 0} condition(s) ({rule.match}) →{' '}
                        <span className="font-mono">
                          {(rule.actions ?? []).map((a) => a.type).join(', ')}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === rule.id || adding}
                        onClick={() => setEditingId(rule.id)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === rule.id}
                        onClick={() => handleRerun(rule.id)}
                      >
                        Re-run
                      </Button>
                      <button
                        type="button"
                        disabled={busyId === rule.id}
                        onClick={() => handleDelete(rule)}
                        className="text-xs font-medium text-err hover:underline disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      )}

      {tab === 'Jobs' && (
        <JobsTab
          jobs={rulesState.jobs}
          statusFilter={rulesState.jobStatus}
          onFilterChange={(next) => {
            rulesState.setJobStatus(next);
            rulesState.refreshJobs(next);
          }}
          onRefresh={rulesState.refreshJobs}
          onRetry={rulesState.retry}
        />
      )}

      {tab === 'Variables' && (
        <VarsTab
          vars={rulesState.vars}
          onSave={rulesState.saveVar}
          onRemove={rulesState.removeVar}
        />
      )}
    </Modal>
  );
}
