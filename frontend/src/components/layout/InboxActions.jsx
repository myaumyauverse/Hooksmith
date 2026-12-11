// Why: the workspace's top-bar actions. Send test webhook is always available; Clear inbox needs the
// manage token, so it only appears in the browser that created the bin.
import { useState } from 'react';
import { clearRequests, sendTestWebhook } from '../../api/endpoints.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';

const PRESETS = [
  { value: 'stripe', label: 'Stripe' },
  { value: 'github', label: 'GitHub' },
  { value: 'razorpay', label: 'Razorpay' },
];

export default function InboxActions({ slug, manageToken, onSent, onCleared }) {
  const { showToast } = useToast();
  const [preset, setPreset] = useState('stripe');
  const [busy, setBusy] = useState(null);

  async function handleSend() {
    setBusy('send');
    try {
      const { request } = await sendTestWebhook(slug, preset);
      showToast(`Test ${preset} webhook received (#${request.seq})`, 'success');
      onSent?.(request);
    } catch (err) {
      showToast(`Could not send test webhook: ${err.message}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleClear() {
    if (!window.confirm('Delete every captured request in this bin?')) return;
    setBusy('clear');
    try {
      const { deleted } = await clearRequests(slug, manageToken);
      showToast(`Cleared ${deleted} request${deleted === 1 ? '' : 's'}`, 'success');
      onCleared?.();
    } catch (err) {
      showToast(`Could not clear inbox: ${err.message}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor="test-preset">
        Test webhook preset
      </label>
      <select
        id="test-preset"
        value={preset}
        onChange={(e) => setPreset(e.target.value)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
      >
        {PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <Button onClick={handleSend} disabled={busy !== null}>
        {busy === 'send' ? 'Sending…' : 'Send test webhook'}
      </Button>
      {manageToken && (
        <Button variant="danger" onClick={handleClear} disabled={busy !== null}>
          Clear
        </Button>
      )}
    </div>
  );
}
