// Why: the inbox data for one bin. Loads the newest page; live updates are added on top of this.
import { useCallback, useEffect, useState } from 'react';
import { listRequests } from '../api/endpoints.js';

export function useRequests(slug) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const { items } = await listRequests(slug, { limit: 50 });
      setRequests(items);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    setLoading(true);
    setRequests([]);
    refresh();
  }, [refresh]);

  return { requests, loading, error, refresh };
}
