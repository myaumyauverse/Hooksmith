// Why: the cURL view of a request. The command comes from the server's curlBuilder (one quoting
// implementation), loaded when the view opens, shown as text and copyable.
import { useEffect, useState } from 'react';
import { getCurl } from '../../api/endpoints.js';
import { useClipboard } from '../../hooks/useClipboard.js';
import Button from '../common/Button.jsx';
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
      <p role="alert" className="text-sm text-red-600">
        Could not build the cURL command: {state.error.message}
      </p>
    );
  }
  if (state.curl === null) return <Spinner label="Building cURL command" />;
  return (
    <div className="relative">
      <pre
        data-testid="curl-view"
        className="overflow-x-auto rounded-md bg-slate-900 p-3 pr-20 font-mono text-sm whitespace-pre-wrap text-slate-100"
      >
        {state.curl}
      </pre>
      <Button
        variant="secondary"
        className="absolute top-2 right-2 py-1 text-xs"
        onClick={() => copy(state.curl)}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}
