// Why: workspace quick-send test webhook preset + Clear inbox action (token-gated).
import { useState } from 'react';
import { clearRequests, sendTestWebhook } from '../../api/endpoints.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';
import { Select } from '../common/Field.jsx';
import { SendIcon, TrashIcon } from '../common/icons.jsx';

const PRESETS = [
  { value: 'stripe', label: 'Stripe' },
  { value: 'github', label: 'GitHub' },
  { value: 'razorpay', label: 'Razorpay' },
];

export default function InboxActions({
  slug,
  manageToken,
  hasRequests = false,
  onSent,
  onCleared,
}) {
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
    <div className="flex flex-wrap items-center gap-2">
      <div data-tour="send-test" className="flex items-center gap-2">
        <Select
          id="test-preset"
          label="Test webhook preset"
          srOnlyLabel
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
          wrapperClassName="w-28"
          className="py-1 text-xs"
        >
          {PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          variant={hasRequests ? 'secondary' : 'primary'}
          onClick={handleSend}
          disabled={busy !== null}
        >
          <SendIcon size={14} />
          <span>{busy === 'send' ? 'Sending…' : 'Send test webhook'}</span>
        </Button>
      </div>
      {manageToken && (
        <Button variant="danger" size="sm" onClick={handleClear} disabled={busy !== null}>
          <TrashIcon size={14} />
          <span>Clear</span>
        </Button>
      )}
    </div>
  );
}
