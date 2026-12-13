// Why: fetches and copies the POSIX-safe cURL command built by the backend.
import { useState } from 'react';
import { getCurl } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';
import { CheckIcon, TerminalIcon } from '../common/icons.jsx';

export default function CopyCurlButton({ requestId, slug }) {
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    try {
      const { curl } = await getCurl(requestId, slug);
      if (!(await copy(curl)))
        showToast('Could not copy: the browser blocked the clipboard', 'error');
    } catch (err) {
      showToast(`Could not build the cURL command: ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" size="sm" onClick={handleClick} disabled={busy}>
      {copied ? <CheckIcon size={14} /> : <TerminalIcon size={14} />}
      <span>{copied ? 'Copied' : 'Copy as cURL'}</span>
    </Button>
  );
}
