// Why: loads the bin's public config once per slug; a 404 is kept as its own state so the page can
// say "bin not found or expired" instead of a generic error.
import { useEffect, useState } from 'react';
import { getBin } from '../api/endpoints.js';

export function useBin(slug) {
  const [state, setState] = useState({ bin: null, loading: true, error: null });

  useEffect(() => {
    const controller = new AbortController();
    setState({ bin: null, loading: true, error: null });
    getBin(slug, { signal: controller.signal })
      .then(({ bin }) => setState({ bin, loading: false, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ bin: null, loading: false, error });
      });
    return () => controller.abort();
  }, [slug]);

  return { ...state, notFound: state.error?.status === 404 };
}
