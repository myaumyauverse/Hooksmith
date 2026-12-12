// Why: loads the diff of two requests for DiffModal. A new pair (or closing the modal) aborts the
// previous fetch, so a slow answer for an old pair can never replace the current one.
import { useEffect, useState } from 'react';
import { diffRequests } from '../api/endpoints.js';

export function useDiff(slug, idA, idB) {
  const [state, setState] = useState({ diff: null, error: null, loading: true });

  useEffect(() => {
    const controller = new AbortController();
    setState({ diff: null, error: null, loading: true });
    diffRequests(slug, idA, idB, { signal: controller.signal })
      .then((diff) => setState({ diff, error: null, loading: false }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setState({ diff: null, error, loading: false });
      });
    return () => controller.abort();
  }, [slug, idA, idB]);

  return state;
}
