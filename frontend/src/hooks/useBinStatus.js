// Why: the recent-bins list lives in this browser, but bins live on the server and expire (or were
// made against another database, e.g. Docker in dev vs Atlas). Check each saved bin so dead ones are
// shown as missing instead of as links to a "Not found" page.
// Returns slug → 'checking' | 'live' | 'missing' | 'unknown' (server unreachable: assume nothing).
import { useEffect, useState } from 'react';
import { getBin } from '../api/endpoints.js';

const CONCURRENCY = 4;

export function useBinStatus(slugs) {
  const key = slugs.join('\n');
  const [status, setStatus] = useState({});

  useEffect(() => {
    const list = key ? key.split('\n') : [];
    const controller = new AbortController();
    setStatus(Object.fromEntries(list.map((s) => [s, 'checking'])));
    let next = 0;

    async function worker() {
      while (next < list.length && !controller.signal.aborted) {
        const slug = list[next];
        next += 1;
        let result;
        try {
          await getBin(slug, { signal: controller.signal });
          result = 'live';
        } catch (err) {
          if (err.name === 'AbortError') return;
          result = err.status === 404 ? 'missing' : 'unknown';
        }
        if (!controller.signal.aborted) setStatus((s) => ({ ...s, [slug]: result }));
      }
    }
    for (let i = 0; i < Math.min(CONCURRENCY, list.length); i += 1) worker();
    return () => controller.abort();
  }, [key]);

  return status;
}
