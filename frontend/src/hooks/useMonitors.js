// Why: state, CRUD actions, immediate check-now triggers, and live SSE updates for M16 monitors.
import { useCallback, useEffect, useState } from 'react';
import {
  checkMonitorNow,
  createMonitor,
  deleteMonitor,
  listMonitors,
  updateMonitor,
} from '../api/endpoints.js';

export function useMonitors(slug, manageToken, { active = false } = {}) {
  const [monitors, setMonitors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    async (signal) => {
      if (!slug || !manageToken) return;
      setLoading(true);
      setError(null);
      try {
        const res = await listMonitors(slug, manageToken, { signal });
        setMonitors(res.monitors ?? []);
      } catch (err) {
        if (err?.name !== 'AbortError') setError(err?.message ?? 'Failed to load monitors');
      } finally {
        setLoading(false);
      }
    },
    [slug, manageToken],
  );

  useEffect(() => {
    if (!active || !manageToken) return undefined;
    const ac = new AbortController();
    load(ac.signal);
    return () => ac.abort();
  }, [active, manageToken, load]);

  const applyMonitorEvent = useCallback((updated) => {
    if (!updated?.id) return;
    setMonitors((prev) =>
      prev.some((m) => m.id === updated.id)
        ? prev.map((m) => (m.id === updated.id ? updated : m))
        : prev,
    );
  }, []);

  const addMonitor = useCallback(
    async (input) => {
      const { monitor } = await createMonitor(slug, input, manageToken);
      setMonitors((prev) => [monitor, ...prev]);
      return monitor;
    },
    [slug, manageToken],
  );

  const toggleMonitor = useCallback(
    async (monitorId, enabled) => {
      const { monitor } = await updateMonitor(slug, monitorId, { enabled }, manageToken);
      setMonitors((prev) => prev.map((m) => (m.id === monitorId ? monitor : m)));
      return monitor;
    },
    [slug, manageToken],
  );

  const removeMonitor = useCallback(
    async (monitorId) => {
      await deleteMonitor(slug, monitorId, manageToken);
      setMonitors((prev) => prev.filter((m) => m.id !== monitorId));
    },
    [slug, manageToken],
  );

  const runCheck = useCallback(
    async (monitorId) => {
      const { monitor } = await checkMonitorNow(slug, monitorId, manageToken);
      setMonitors((prev) => prev.map((m) => (m.id === monitorId ? monitor : m)));
      return monitor;
    },
    [slug, manageToken],
  );

  return {
    monitors,
    loading,
    error,
    applyMonitorEvent,
    addMonitor,
    toggleMonitor,
    removeMonitor,
    runCheck,
  };
}
