// Why: empty bin state centered over GridBackdrop with URL copy, tabbed code snippets, and signed sample triggers.
import { useMemo, useState } from 'react';
import { sendTestWebhook } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import { buildSnippets } from '../../lib/snippets.js';
import Button from '../common/Button.jsx';
import GridBackdrop from '../common/GridBackdrop.jsx';
import { CheckIcon, CompassIcon, CopyIcon, SendIcon } from '../common/icons.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import Tabs, { TabPanel } from '../common/Tabs.jsx';

const TABS = [
  { id: 'curl', label: 'cURL' },
  { id: 'fetch', label: 'fetch' },
  { id: 'python', label: 'Python' },
];
const SAMPLES = [
  ['stripe', 'Stripe'],
  ['github', 'GitHub'],
  ['razorpay', 'Razorpay'],
];

export default function GettingStarted({ slug, hookUrl, onSent, onStartTour }) {
  const snippets = useMemo(() => buildSnippets(hookUrl), [hookUrl]);
  const [tab, setTab] = useState('curl');
  const [busy, setBusy] = useState(null);
  const { copied, copy } = useClipboard();
  const { copied: urlCopied, copy: copyUrl } = useClipboard();
  const { showToast } = useToast();

  async function handleCopy(text, isUrl = false) {
    const ok = isUrl ? await copyUrl(text) : await copy(text);
    if (!ok) showToast('Copy failed, select the text and copy it', 'error');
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
    <GridBackdrop className="flex min-h-full items-center justify-center p-4 sm:p-6">
      <Panel
        as="section"
        aria-labelledby="gs-title"
        className="w-full max-w-2xl space-y-6 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <SectionLabel>Ready to capture</SectionLabel>
            <h2 id="gs-title" className="mt-1.5 text-xl font-semibold tracking-tight text-fg">
              Send your first request
            </h2>
            <p className="mt-1 text-sm text-muted">
              1. Copy this URL below — anything sent to any method or subpath arrives live over SSE.
            </p>
          </div>
          {onStartTour && (
            <Button variant="secondary" size="sm" onClick={onStartTour} className="shrink-0">
              <CompassIcon size={14} />
              <span>Start guided tour</span>
            </Button>
          )}
        </div>
        <div>
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface-2 px-3 py-2">
            <code
              data-testid="gs-hook-url"
              className="min-w-0 flex-1 font-mono text-xs break-all text-fg sm:text-[13px]"
            >
              {hookUrl}
            </code>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Copy hook URL"
              onClick={() => handleCopy(hookUrl, true)}
              className="shrink-0"
            >
              {urlCopied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <SectionLabel>2. Send via terminal or code</SectionLabel>
          <Tabs
            tabs={TABS}
            value={tab}
            onChange={setTab}
            ariaLabel="Snippet language"
            idPrefix="gs"
            variant="underline"
          />
          <TabPanel idPrefix="gs" id={tab} active>
            <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-border bg-code">
              <pre
                data-testid="gs-snippet"
                className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-code-fg"
              >
                <code>{snippets[tab]}</code>
              </pre>
              <Button
                variant="secondary"
                size="sm"
                className="absolute top-2.5 right-2.5"
                onClick={() => handleCopy(snippets[tab])}
              >
                {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
          </TabPanel>
        </div>

        <div className="border-t border-border pt-4">
          <SectionLabel className="mb-2.5">3. Or fire a signed test webhook right now</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map(([preset, label]) => (
              <Button
                key={preset}
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                onClick={() => sendSample(preset)}
              >
                <SendIcon size={13} />
                <span>{busy === preset ? 'Sending…' : `${label} sample`}</span>
              </Button>
            ))}
          </div>
        </div>
      </Panel>
    </GridBackdrop>
  );
}
