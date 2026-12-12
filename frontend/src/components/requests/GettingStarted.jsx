// Why: an empty bin is the first thing a new user sees, so it shows how to send a request: the hook
// URL, copyable snippets in three languages and one-click signed sample webhooks.
import { useMemo, useState } from 'react';
import { sendTestWebhook } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import { buildSnippets } from '../../lib/snippets.js';
import Button from '../common/Button.jsx';

const TABS = [
  ['curl', 'cURL'],
  ['fetch', 'fetch'],
  ['python', 'Python'],
];
const SAMPLES = [
  ['stripe', 'Stripe'],
  ['github', 'GitHub'],
  ['razorpay', 'Razorpay'],
];

export default function GettingStarted({ slug, hookUrl, onSent }) {
  const snippets = useMemo(() => buildSnippets(hookUrl), [hookUrl]);
  const [tab, setTab] = useState('curl');
  const [busy, setBusy] = useState(null);
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();

  async function handleCopy(text) {
    if (!(await copy(text))) showToast('Copy failed, select the text and copy it', 'error');
  }

  async function sendSample(preset) {
    setBusy(preset);
    try {
      const { request } = await sendTestWebhook(slug, preset);
      onSent?.(request);
    } catch (err) {
      showToast(`Could not send the sample: ${err.message}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="gs-title" className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h2 id="gs-title" className="text-lg font-semibold">
          Send your first request
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Anything sent to this URL, with any method or path after it, shows up here instantly.
        </p>
        <code
          data-testid="gs-hook-url"
          className="mt-3 block rounded bg-slate-100 px-3 py-2 font-mono text-sm break-all dark:bg-slate-800"
        >
          {hookUrl}
        </code>
      </div>

      <div>
        <div role="tablist" aria-label="Snippet language" className="flex gap-1">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-t px-3 py-1 text-sm ${
                tab === id
                  ? 'bg-slate-900 text-white dark:bg-slate-700'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative">
          <pre
            role="tabpanel"
            data-testid="gs-snippet"
            className="overflow-x-auto rounded-b rounded-tr bg-slate-900 p-4 pr-20 font-mono text-xs text-slate-100"
          >
            {snippets[tab]}
          </pre>
          <Button
            variant="secondary"
            className="absolute top-2 right-2 py-1 text-xs"
            onClick={() => handleCopy(snippets[tab])}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">Or send a signed sample</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLES.map(([preset, label]) => (
            <Button
              key={preset}
              variant="secondary"
              disabled={busy !== null}
              onClick={() => sendSample(preset)}
            >
              {busy === preset ? 'Sending…' : `${label} sample`}
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
