// Why: loads the bin's public config once per slug; a 404 is kept as its own state so the page can
// say "bin not found or expired" instead of a generic error. Other failures (server down, network) are
// retried every BIN_RETRY_MS, so the page recovers by itself when the backend comes back; retry() lets
// the user try at once. A 404 is final and never retried. setBin replaces the bin after a config save.
import { useCallback, useEffect, useState } from 'react';
import { getBin } from '../api/endpoints.js';

export const BIN_RETRY_MS = 5000;

export function useBin(slug) {
  const [state, setState] = useState({ bin: null, loading: true, error: null });
  // The attempt counter belongs to one slug, so moving to another bin starts again at attempt 0.
  const [retries, setRetries] = useState({ slug, count: 0 });
  const attempt = retries.slug === slug ? retries.count : 0;

  const retry = useCallback(
    () => setRetries((r) => ({ slug, count: (r.slug === slug ? r.count : 0) + 1 })),
    [slug],
  );

  useEffect(() => {
    const controller = new AbortController();
    let timer = null;
    // Show the spinner only on the first load; while retrying, the error page stays up.
    if (attempt === 0) setState({ bin: null, loading: true, error: null });
    getBin(slug, { signal: controller.signal })
      .then(({ bin }) => setState({ bin, loading: false, error: null }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState({ bin: null, loading: false, error });
        if (error.status !== 404) timer = setTimeout(retry, BIN_RETRY_MS);
      });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [slug, attempt, retry]);

  // After a successful save the server returns the updated bin; use it instead of loading again.
  const setBin = useCallback((bin) => setState((s) => ({ ...s, bin })), []);

  return { ...state, notFound: state.error?.status === 404, retry, setBin };
}
