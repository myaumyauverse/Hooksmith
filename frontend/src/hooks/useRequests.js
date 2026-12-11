// Why: the live inbox for one bin. Polls the newest page every 2s (SSE replaces this in M6).
// A setTimeout chain, not setInterval: the next poll is scheduled only after the previous one finished,
// so a slow server never gets overlapping requests. Polling pauses while the tab is hidden, and every
// timer and in-flight fetch is cancelled on unmount or slug change. A 404 (bin missing, expired or
// deleted) ends polling: retrying cannot bring the bin back.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listRequests } from '../api/endpoints.js';

export const POLL_MS = 2000;
const PAGE_SIZE = 50;

/** Returns prev when the page holds the same requests, so React skips a re-render on idle polls. */
export function mergeLatest(prev, page) {
  const same = prev.length === page.length && prev.every((r, i) => r.id === page[i].id);
  return same ? prev : page;
}

export function useRequests(slug, { enabled = true } = {}) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const fetchRef = useRef(null);

  useEffect(() => {
    let timer = null;
    let controller = null;
    let stopped = false;

    setRequests([]);
    setLoading(true);
    setError(null);
    if (!enabled) return undefined;

    async function poll() {
      if (stopped) return;
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      try {
        const { items } = await listRequests(
          slug,
          { limit: PAGE_SIZE },
          { signal: controller.signal },
        );
        if (stopped) return;
        setRequests((prev) => mergeLatest(prev, items));
        setError(null);
      } catch (err) {
        if (stopped || err.name === 'AbortError') return;
        setError(err); // keep the list and keep polling: the server may come back
        if (err.status === 404) {
          stopped = true;
          setLoading(false);
          return;
        }
      }
      setLoading(false);
      if (!stopped && !document.hidden) timer = setTimeout(poll, POLL_MS);
    }

    function onVisibility() {
      if (document.hidden) clearTimeout(timer);
      else poll();
    }

    fetchRef.current = poll;
    poll();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [slug, enabled]);

  // Poll right away (after sending a test webhook or clearing) instead of waiting for the next tick.
  const refresh = useCallback(() => fetchRef.current?.(), []);

  return { requests, loading, error, refresh };
}
