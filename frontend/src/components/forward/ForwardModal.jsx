// Why: settings for "forward from this browser": on/off and the target URL, kept per bin in this
// browser only. Explains the trade-off: it reaches localhost, but only while this tab is open and
// only if the target allows CORS.
import { useId, useState } from 'react';
import { MAX_PER_MINUTE, validateTarget } from '../../lib/browserForward.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

export default function ForwardModal({ settings, hookUrl, onSave, onClose }) {
  const id = useId();
  const formId = `${id}-form`;
  const [enabled, setEnabled] = useState(settings.enabled);
  const [url, setUrl] = useState(settings.url);
  const problem = url.trim() ? validateTarget(url, hookUrl) : enabled ? 'Enter a target URL' : null;

  function handleSubmit(e) {
    e.preventDefault();
    if (problem) return;
    onSave({ enabled, url: url.trim() });
    onClose();
  }

  return (
    <Modal
      title="Forward from this browser"
      description="Send arriving requests directly from this open tab to a local target."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={Boolean(problem)}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-muted">
          Every new request is sent on from <strong className="text-fg">this tab</strong> to your
          target, so it can reach <code className="font-mono text-fg">http://localhost</code> on
          your machine. Nothing is sent by the server.
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-fg">
          <input
            type="checkbox"
            className="accent-accent"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Forward new requests automatically
        </label>
        <label className="block text-sm font-medium text-fg" htmlFor="forward-url">
          Target URL
          <input
            id="forward-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://localhost:3000/webhook"
            aria-invalid={Boolean(problem)}
            aria-describedby="forward-help"
            className={`mt-1 block w-full rounded-[var(--radius-control)] border bg-surface-2 px-2.5 py-1.5 font-mono text-sm text-fg placeholder:text-muted focus:outline-none ${
              problem ? 'border-err focus:border-err' : 'border-border focus:border-accent'
            }`}
          />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-err">
            {problem}
          </p>
        )}
        <ul id="forward-help" className="list-disc space-y-1 pl-5 text-xs text-muted">
          <li>
            Method, headers and body are sent as captured. Browser-controlled headers (Host, Cookie,
            Origin…) are left out.
          </li>
          <li>
            The target must allow CORS from this page, or the browser blocks it and only “failed” is
            shown.
          </li>
          <li>Requests already in the inbox are not sent. Use “Forward now” on one to send it.</li>
          <li>More than {MAX_PER_MINUTE} in a minute switches auto-forwarding off.</li>
        </ul>
      </form>
    </Modal>
  );
}
