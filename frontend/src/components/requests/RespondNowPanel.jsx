// Why: interactive "Respond now" panel shown while a captured request is held open (M15),
// giving a live countdown, 200/400/500 presets, custom headers, and manual response submission.
import { useId, useState } from 'react';
import { respondToRequest } from '../../api/endpoints.js';
import { useNow } from '../../hooks/useNow.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';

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
    <section
      aria-label="Respond now"
      className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-amber-900">Caller waiting for response</h3>
          <p className="text-xs text-amber-800">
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
        <p className="mt-3 text-xs text-amber-900">
          View-only mode: open with an edit token to answer held connections manually.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
            <label htmlFor={`${id}-status`} className="block text-xs font-medium text-slate-700">
              Status
              <input
                id={`${id}-status`}
                type="number"
                min={200}
                max={599}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
            <label htmlFor={`${id}-ct`} className="block text-xs font-medium text-slate-700">
              Content-Type
              <input
                id={`${id}-ct`}
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
              />
            </label>
          </div>

          <label htmlFor={`${id}-body`} className="block text-xs font-medium text-slate-700">
            Body
            <textarea
              id={`${id}-body`}
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 block w-full rounded border border-slate-300 bg-white p-2 font-mono text-xs"
            />
          </label>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">Headers (optional)</span>
              <Button
                type="button"
                variant="secondary"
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
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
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
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`Remove response header ${i + 1}`}
                  onClick={() => setHeaders((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ✕
                </Button>
              </div>
            ))}
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={sending}>
              {sending ? 'Sending…' : 'Respond now'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
