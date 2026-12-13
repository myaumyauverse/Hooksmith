// Why: modal panel for M16 endpoint uptime monitors: list states/history, run immediate checks,
// and create monitors with optional transition notifications.
import { useId, useState } from 'react';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import Badge from '../common/Badge.jsx';

const STATE_BADGE = {
  up: 'bg-emerald-100 text-emerald-800',
  down: 'bg-red-100 text-red-700',
  unknown: 'bg-slate-100 text-slate-600',
};

const EMPTY_FORM = {
  name: '',
  url: '',
  method: 'GET',
  intervalSeconds: '60',
  expectedStatus: '200',
  keyword: '',
  notifyEnabled: false,
  notifyProvider: 'discord',
  notifyWebhookUrl: '',
};

export default function MonitorsModal({ monitorsState, onClose, onNotice }) {
  const id = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [checkingId, setCheckingId] = useState(null);
  const [formError, setFormError] = useState(null);

  const { monitors, loading, error, addMonitor, toggleMonitor, removeMonitor, runCheck } =
    monitorsState;

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    try {
      const payload = {
        name: form.name.trim(),
        url: form.url.trim(),
        method: form.method,
        intervalSeconds: Number(form.intervalSeconds) || 60,
        expectedStatus: form.expectedStatus.trim() ? Number(form.expectedStatus) : null,
        keyword: form.keyword,
        notify: form.notifyEnabled
          ? {
              enabled: true,
              provider: form.notifyProvider,
              webhookUrl: form.notifyWebhookUrl.trim(),
            }
          : { enabled: false, provider: form.notifyProvider, webhookUrl: '' },
      };
      await addMonitor(payload);
      setForm(EMPTY_FORM);
      onNotice?.('Monitor created', 'success');
    } catch (err) {
      setFormError(err?.details?.[0]?.message ?? err?.message ?? 'Could not create monitor');
    } finally {
      setCreating(false);
    }
  }

  async function handleCheckNow(monitorId) {
    setCheckingId(monitorId);
    try {
      const updated = await runCheck(monitorId);
      onNotice?.(
        `${updated.name}: ${updated.state.toUpperCase()}`,
        updated.state === 'up' ? 'success' : 'error',
      );
    } catch (err) {
      onNotice?.(err?.message ?? 'Check failed', 'error');
    } finally {
      setCheckingId(null);
    }
  }

  return (
    <Modal title="Endpoint monitors" onClose={onClose} size="lg">
      <div className="space-y-5">
        <p className="text-xs text-slate-500">
          Scheduled probes run via safeFetch (SSRF-guarded) and alert only when state transitions
          (up ↔ down).
        </p>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <section aria-label="Configured monitors" className="space-y-2">
          {loading ? (
            <p className="text-sm text-slate-500">Loading monitors…</p>
          ) : monitors.length === 0 ? (
            <p className="rounded border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
              No monitors yet. Add one below to check an endpoint periodically.
            </p>
          ) : (
            <ul className="space-y-2">
              {monitors.map((m) => {
                const latest = m.history?.[m.history.length - 1];
                return (
                  <li
                    key={m.id}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge className={STATE_BADGE[m.state] ?? STATE_BADGE.unknown}>
                            {m.state}
                          </Badge>
                          <span className="font-medium text-slate-900">{m.name}</span>
                          {!m.enabled && <span className="text-xs text-slate-400">(paused)</span>}
                        </div>
                        <p className="mt-1 truncate font-mono text-xs text-slate-600">
                          {m.method} {m.url} · every {m.intervalSeconds}s
                        </p>
                        {latest && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            Last: {latest.status ?? 'err'} · {latest.latencyMs}ms
                            {latest.error ? ` — ${latest.error}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          disabled={checkingId === m.id}
                          onClick={() => handleCheckNow(m.id)}
                        >
                          {checkingId === m.id ? 'Checking…' : 'Check now'}
                        </Button>
                        <Button variant="secondary" onClick={() => toggleMonitor(m.id, !m.enabled)}>
                          {m.enabled ? 'Pause' : 'Resume'}
                        </Button>
                        <Button variant="danger" onClick={() => removeMonitor(m.id)}>
                          Delete
                        </Button>
                      </div>
                    </div>

                    {m.history?.length > 0 && (
                      <div
                        className="mt-2 flex items-center gap-1"
                        aria-label={`${m.name} recent checks`}
                      >
                        {m.history.slice(-15).map((h, i) => (
                          <span
                            key={i}
                            title={`${h.state} · ${h.status ?? h.error ?? 'err'} (${h.latencyMs}ms)`}
                            className={`h-2 w-2 rounded-full ${
                              h.state === 'up' ? 'bg-emerald-500' : 'bg-red-500'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
        >
          <h3 className="text-sm font-medium text-slate-900">New monitor</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label htmlFor={`${id}-name`} className="block text-xs font-medium text-slate-700">
              Name
              <input
                id={`${id}-name`}
                required
                placeholder="Payments health"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              />
            </label>
            <label htmlFor={`${id}-url`} className="block text-xs font-medium text-slate-700">
              Target URL
              <input
                id={`${id}-url`}
                required
                type="url"
                placeholder="https://api.example.com/health"
                value={form.url}
                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label htmlFor={`${id}-method`} className="block text-xs font-medium text-slate-700">
              Method
              <select
                id={`${id}-method`}
                value={form.method}
                onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                <option value="GET">GET</option>
                <option value="HEAD">HEAD</option>
                <option value="POST">POST</option>
              </select>
            </label>
            <label htmlFor={`${id}-interval`} className="block text-xs font-medium text-slate-700">
              Interval (s)
              <input
                id={`${id}-interval`}
                type="number"
                min={30}
                max={86400}
                value={form.intervalSeconds}
                onChange={(e) => setForm((f) => ({ ...f, intervalSeconds: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
            <label htmlFor={`${id}-status`} className="block text-xs font-medium text-slate-700">
              Expected status
              <input
                id={`${id}-status`}
                type="number"
                min={100}
                max={599}
                placeholder="2xx"
                value={form.expectedStatus}
                onChange={(e) => setForm((f) => ({ ...f, expectedStatus: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
            <label htmlFor={`${id}-keyword`} className="block text-xs font-medium text-slate-700">
              Keyword (optional)
              <input
                id={`${id}-keyword`}
                placeholder='"ok"'
                value={form.keyword}
                onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.notifyEnabled}
                onChange={(e) => setForm((f) => ({ ...f, notifyEnabled: e.target.checked }))}
              />
              Alert Slack / Discord / webhook on state transition
            </label>
            {form.notifyEnabled && (
              <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                <select
                  aria-label="Alert provider"
                  value={form.notifyProvider}
                  onChange={(e) => setForm((f) => ({ ...f, notifyProvider: e.target.value }))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  <option value="discord">Discord</option>
                  <option value="slack">Slack</option>
                  <option value="generic">Generic JSON</option>
                </select>
                <input
                  aria-label="Alert webhook URL"
                  required
                  type="url"
                  placeholder="https://discord.com/api/webhooks/..."
                  value={form.notifyWebhookUrl}
                  onChange={(e) => setForm((f) => ({ ...f, notifyWebhookUrl: e.target.value }))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
                />
              </div>
            )}
          </div>

          {formError && (
            <p role="alert" className="text-xs text-red-600">
              {formError}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={creating}>
              {creating ? 'Adding…' : 'Add monitor'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
