// Why: text-only server-built cURL command viewer with one-click copy.
import { useEffect, useState } from 'react';
import { getCurl } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import Button from '../common/Button.jsx';
import { CheckIcon, CopyIcon } from '../common/icons.jsx';
import Spinner from '../common/Spinner.jsx';

export default function CurlView({ requestId, slug }) {
  const [state, setState] = useState({ curl: null, error: null });
  const { copied, copy } = useClipboard();

  useEffect(() => {
    const ctrl = new AbortController();
    getCurl(requestId, slug, { signal: ctrl.signal })
      .then(({ curl }) => setState({ curl, error: null }))
      .catch((err) => err?.name !== 'AbortError' && setState({ curl: null, error: err }));
    return () => ctrl.abort();
  }, [requestId, slug]);

  if (state.error) {
    return (
      <p role="alert" className="text-sm text-err">
        Could not build the cURL command: {state.error.message}
      </p>
    );
  }
  if (state.curl === null) return <Spinner label="Building cURL command" />;
  return (
    <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-border bg-code">
      <pre
        data-testid="curl-view"
        className="overflow-x-auto p-3 pr-24 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-code-fg"
      >
        {state.curl}
      </pre>
      <Button
        variant="secondary"
        size="sm"
        className="absolute top-2.5 right-2.5"
        onClick={() => copy(state.curl)}
      >
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </Button>
    </div>
  );
}
