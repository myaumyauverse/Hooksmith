// Why: settings for "forward from this browser": on/off and the target URL, kept per bin in this
// browser only. Explains the trade-off: it reaches localhost, but only while this tab is open and
// only if the target allows CORS.
import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import { MAX_PER_MINUTE, validateTarget } from '../../lib/browserForward.js';

export default function ForwardModal({ settings, hookUrl, onSave, onClose }) {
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
    <Modal title="Forward from this browser" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Every new request is sent on from <strong>this tab</strong> to your target, so it can
          reach <code>http://localhost</code> on your machine. Nothing is sent by the server.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Forward new requests automatically
        </label>
        <label className="block text-sm font-medium" htmlFor="forward-url">
          Target URL
          <input
            id="forward-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://localhost:3000/webhook"
            aria-invalid={Boolean(problem)}
            aria-describedby="forward-help"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm"
          />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-red-600">
            {problem}
          </p>
        )}
        <ul id="forward-help" className="list-disc space-y-1 pl-5 text-xs text-slate-500">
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
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={Boolean(problem)}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
