// Why: "Copy as cURL". The command is built by the server (one quoting implementation, unit-tested
// against a real shell), fetched when clicked, then copied.
import { useState } from 'react';
import { getCurl } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';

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
    <Button variant="secondary" onClick={handleClick} disabled={busy}>
      {copied ? 'Copied' : 'Copy as cURL'}
    </Button>
  );
}
