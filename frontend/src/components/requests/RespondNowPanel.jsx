// Why: docked live "Respond now" panel shown while a captured request is held open (M15).
import { useId, useState } from 'react';
import { respondToRequest } from '../../api/endpoints.js';
import { useNow } from '../../hooks/useNow.js';
import { useToast } from '../../hooks/useToast.js';
import { StatusPill } from '../common/Badge.jsx';
import Button from '../common/Button.jsx';
import { Input, Textarea } from '../common/Field.jsx';
import { CloseIcon } from '../common/icons.jsx';
import Panel from '../common/Panel.jsx';

const QUICK_PRESETS = [
  { label: '200 OK', status: '200', body: '{"ok":true}' },
  { label: '400 Bad Request', status: '400', body: '{"error":"bad_request"}' },
  { label: '500 Error', status: '500', body: '{"error":"simulated_failure"}' },
];

export default function RespondNowPanel({ request, manageToken, onResponded }) {
  const id = useId();
  const now = useNow(1000);
  const { showToast } = useToast();
  const [status, setStatus] = useState('200');
  const [contentType, setContentType] = useState('application/json');
  const [body, setBody] = useState('{"ok":true}');
  const [headers, setHeaders] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  if (!request?.pending) return null;

  const remainingSec = request.pendingUntil
    ? Math.max(0, Math.ceil((new Date(request.pendingUntil).getTime() - now) / 1000))
    : null;

  async function handleSubmit(e) {
    e.preventDefault();
    const numericStatus = Number(status);
    if (!Number.isInteger(numericStatus) || numericStatus < 200 || numericStatus > 599) {
      setError('Status must be an integer from 200 to 599');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const cleanHeaders = headers
        .map((h) => ({ key: h.key.trim(), value: h.value }))
        .filter((h) => h.key !== '');
      const payload = {
        status: numericStatus,
        contentType: contentType.trim() || 'application/json',
        body,
        ...(cleanHeaders.length > 0 ? { headers: cleanHeaders } : {}),
      };
      const res = await respondToRequest(request.id, payload, manageToken);
      onResponded?.(res.request);
      showToast(`Sent ${numericStatus} reply to caller`, 'success');
    } catch (err) {
      setError(err?.details?.[0]?.message ?? err?.message ?? 'Could not send manual response');
    } finally {
      setSending(false);
    }
  }

  return (
    <Panel as="section" aria-label="Respond now" className="border-warn-border bg-warn-bg/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-fg">Caller waiting for response</h3>
            <StatusPill tone="warn" dot>
              {remainingSec !== null ? `${remainingSec}s` : 'pending'}
            </StatusPill>
          </div>
          <p className="mt-0.5 text-xs text-warn">
            {remainingSec !== null
              ? `${remainingSec}s remaining before bin default fallback`
              : 'Waiting for manual response'}
          </p>
        </div>
        {manageToken && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatus(preset.status);
                  setContentType('application/json');
                  setBody(preset.body);
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {!manageToken ? (
        <p className="mt-3 text-xs text-warn">
          View-only mode: open with an edit token to answer held connections manually.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
            <Input
              id={`${id}-status`}
              label="Status"
              type="number"
              mono
              min={200}
              max={599}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            />
            <Input
              id={`${id}-ct`}
              label="Content-Type"
              mono
              value={contentType}
              onChange={(e) => setContentType(e.target.value)}
            />
          </div>

          <Textarea
            id={`${id}-body`}
            label="Body"
            mono
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Headers (optional)</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setHeaders((prev) => [...prev, { key: '', value: '' }])}
              >
                Add header
              </Button>
            </div>
            {headers.map((h, i) => (
              <div key={i} className="flex gap-2">
                <input
                  aria-label={`Response header ${i + 1} name`}
                  placeholder="X-Custom"
                  value={h.key}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, key: e.target.value } : row)),
                    )
                  }
                  className="min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
                <input
                  aria-label={`Response header ${i + 1} value`}
                  placeholder="value"
                  value={h.value}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, value: e.target.value } : row)),
                    )
                  }
                  className="min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={`Remove response header ${i + 1}`}
                  onClick={() => setHeaders((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  <CloseIcon size={12} />
                </Button>
              </div>
            ))}
          </div>

          {error && (
            <p role="alert" className="text-xs text-err">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={sending}>
              {sending ? 'Sending…' : 'Respond now'}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
