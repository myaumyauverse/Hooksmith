// Why: the live inbox for one bin. Loads the newest page once, then the server pushes new requests over
// Server-Sent Events (EventSource). Polling every 2s is the fallback when live updates are not possible.
//
// No gap between the first page and the stream: the stream opens with ?lastEventId=<newest seq loaded>,
// so the server replays anything captured in between. On a reconnect the browser itself sends the
// Last-Event-ID header. The server re-sends a few recent seqs on purpose, so requests are merged by id.
//
// When to give up on the stream and poll instead:
// - the browser closed it for good (readyState CLOSED: the response was an error, e.g. the bin is gone);
// - it never opened after MAX_STREAM_ERRORS tries (a proxy that blocks or buffers event streams).
// A stream that was open and then dropped (server restarting) is left to reconnect by itself.
//
// Polling is a setTimeout chain, not setInterval, so a slow server never gets overlapping requests. It
// pauses while the tab is hidden. A 404 (bin missing, expired or deleted) ends all updates. Every timer,
// fetch and stream is cleaned up on unmount or slug change.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listRequests, streamUrl } from '../api/endpoints.js';

export const POLL_MS = 2000;
export const PAGE_SIZE = 50;
export const MAX_STREAM_ERRORS = 3;

const LOST = Object.assign(new Error('Live connection lost, reconnecting…'), { status: 0 });

/** Returns prev when the page holds the same requests, so React skips a re-render on idle polls. */
export function mergeLatest(prev, page) {
  const same = prev.length === page.length && prev.every((r, i) => r.id === page[i].id);
  return same ? prev : page;
}

/**
 * Adds one pushed request in seq order (newest first); duplicates are ignored. The list keeps its
 * length (at least PAGE_SIZE), so older pages loaded with "Load older" are not dropped.
 */
export function addRequest(prev, item) {
  if (prev.some((r) => r.id === item.id)) return prev;
  const next = [...prev];
  const at = next.findIndex((r) => r.seq < item.seq);
  next.splice(at === -1 ? next.length : at, 0, item);
  return next.slice(0, Math.max(PAGE_SIZE, prev.length));
}

/** Older items appended after the list, skipping any already present. */
export function appendOlder(prev, items) {
  const have = new Set(prev.map((r) => r.id));
  return [...prev, ...items.filter((r) => !have.has(r.id))];
}

/**
 * @returns {{ requests: object[], loading: boolean, error: Error|null,
 *   mode: 'connecting'|'live'|'polling', refresh: () => void,
 *   updateRequest: (id: string, update: (request: object) => object) => void,
 *   removeRequest: (id: string) => void, hasOlder: boolean, loadingOlder: boolean,
 *   loadOlder: () => Promise<void> }}
 */
export function useRequests(slug, { enabled = true, onJob, onMonitor, onBinDeleted } = {}) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState('connecting');
  const [hasOlder, setHasOlder] = useState(false);
  // How many the bin holds in all (from the first page), kept in step with stream events.
  const [total, setTotal] = useState(0);
  const knownIds = useRef(new Set());
  const [loadingOlder, setLoadingOlder] = useState(false);
  const refreshRef = useRef(null);
  const requestsRef = useRef(requests);
  requestsRef.current = requests;
  const onJobRef = useRef(onJob);
  onJobRef.current = onJob;
  const onMonitorRef = useRef(onMonitor);
  onMonitorRef.current = onMonitor;
  const onBinDeletedRef = useRef(onBinDeleted);
  onBinDeletedRef.current = onBinDeleted;

  useEffect(() => {
    let timer = null;
    let controller = null;
    let source = null;
    let stopped = false;
    let polling = typeof EventSource === 'undefined';

    setRequests([]);
    setHasOlder(false);
    setTotal(0);
    knownIds.current = new Set();
    setLoading(true);
    setError(null);
    setMode(polling ? 'polling' : 'connecting');
    if (!enabled) return undefined;

    /** Fetches the newest page. Until the stream is up (or when polling), it repeats every POLL_MS. */
    async function load() {
      if (stopped || source) return;
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      let items;
      let nextCursor;
      let pageTotal;
      try {
        ({
          items,
          nextCursor,
          total: pageTotal,
        } = await listRequests(slug, { limit: PAGE_SIZE }, { signal: controller.signal }));
      } catch (err) {
        if (stopped || err.name === 'AbortError') return;
        setError(err); // keep the list and keep trying: the server may come back
        setLoading(false);
        if (err.status === 404) stop();
        else schedule();
        return;
      }
      if (stopped) return;
      // A poll only refreshes the newest page; once older pages are loaded, merge instead of replacing.
      setRequests((prev) =>
        prev.length > PAGE_SIZE
          ? items.reduceRight((acc, r) => addRequest(acc, r), prev)
          : mergeLatest(prev, items),
      );
      setHasOlder((had) => had || nextCursor !== null);
      for (const r of items) knownIds.current.add(r.id);
      if (Number.isInteger(pageTotal)) setTotal(pageTotal);
      setError(null);
      setLoading(false);
      if (polling) schedule();
      else openStream(items[0]?.seq ?? 0);
    }

    function schedule() {
      if (!stopped && !document.hidden) timer = setTimeout(load, POLL_MS);
    }

    function openStream(lastSeq) {
      let opened = false;
      let errors = 0;
      source = new EventSource(streamUrl(slug, lastSeq));
      source.onopen = () => {
        opened = true;
        errors = 0;
        setMode('live');
        setError(null);
      };
      source.addEventListener('request', (e) => {
        try {
          const item = JSON.parse(e.data);
          if (!knownIds.current.has(item.id)) {
            knownIds.current.add(item.id);
            setTotal((t) => t + 1);
          }
          setRequests((prev) => addRequest(prev, item));
        } catch {
          // A malformed event is skipped; the next replay or poll still has the request.
        }
      });
      source.addEventListener('pending', (e) => {
        try {
          const item = JSON.parse(e.data);
          if (!knownIds.current.has(item.id)) {
            knownIds.current.add(item.id);
            setTotal((t) => t + 1);
          }
          setRequests((prev) =>
            prev.some((r) => r.id === item.id)
              ? prev.map((r) => (r.id === item.id ? { ...r, ...item } : r))
              : addRequest(prev, item),
          );
        } catch {
          // ignore malformed pending event
        }
      });
      source.addEventListener('cleared', () => {
        setRequests([]);
        setTotal(0);
        knownIds.current = new Set();
      });
      // Tags, pin or note changed (in any tab), or one request was deleted.
      source.addEventListener('updated', (e) => {
        try {
          const item = JSON.parse(e.data);
          setRequests((prev) => prev.map((r) => (r.id === item.id ? { ...r, ...item } : r)));
        } catch {
          // ignore a malformed event
        }
      });
      source.addEventListener('deleted', (e) => {
        try {
          const { id } = JSON.parse(e.data);
          setRequests((prev) => prev.filter((r) => r.id !== id));
          if (knownIds.current.delete(id)) setTotal((t) => Math.max(0, t - 1));
        } catch {
          // ignore a malformed event
        }
      });
      source.addEventListener('job', (e) => {
        try {
          onJobRef.current?.(JSON.parse(e.data));
        } catch {
          // ignore a malformed event
        }
      });
      source.addEventListener('monitor', (e) => {
        try {
          onMonitorRef.current?.(JSON.parse(e.data));
        } catch {
          // ignore a malformed event
        }
      });
      // The bin was deleted (here or in another tab): stop for good instead of reconnecting to a 404.
      source.addEventListener('bin-deleted', () => {
        stop();
        onBinDeletedRef.current?.();
      });
      source.onerror = () => {
        errors += 1;
        const closed = source.readyState === EventSource.CLOSED;
        if (closed || (!opened && errors >= MAX_STREAM_ERRORS)) {
          fallBackToPolling();
        } else if (opened) {
          setError(LOST); // the browser reconnects by itself and resumes from Last-Event-ID
        }
      };
    }

    function closeStream() {
      if (!source) return;
      source.onopen = null;
      source.onerror = null;
      source.close();
      source = null;
    }

    function fallBackToPolling() {
      closeStream();
      polling = true;
      setMode('polling');
      load();
    }

    function stop() {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      closeStream();
    }

    function onVisibility() {
      if (source) return; // an open stream costs nothing while hidden
      if (document.hidden) clearTimeout(timer);
      else load();
    }

    // Fetch now (after sending a test webhook or clearing). A live stream gets those events pushed.
    refreshRef.current = () => {
      if (polling) load();
    };
    load();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [slug, enabled]);

  const refresh = useCallback(() => refreshRef.current?.(), []);
  // Local change to one request (a new replay entry): the live stream only pushes new captures.
  const updateRequest = useCallback(
    (id, update) => setRequests((prev) => prev.map((r) => (r.id === id ? update(r) : r))),
    [],
  );

  const removeRequest = useCallback((id) => {
    setRequests((prev) => prev.filter((r) => r.id !== id));
    if (knownIds.current.delete(id)) setTotal((t) => Math.max(0, t - 1));
  }, []);

  /** Fetches the page before the oldest request shown and appends it. */
  const loadOlder = useCallback(async () => {
    const list = requestsRef.current;
    const oldest = list[list.length - 1];
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const { items, nextCursor } = await listRequests(slug, {
        limit: PAGE_SIZE,
        cursor: oldest.seq,
      });
      for (const r of items) knownIds.current.add(r.id);
      setRequests((prev) => appendOlder(prev, items));
      setHasOlder(nextCursor !== null);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingOlder(false);
    }
  }, [slug]);

  return {
    requests,
    total,
    loading,
    error,
    mode,
    refresh,
    updateRequest,
    removeRequest,
    hasOlder,
    loadingOlder,
    loadOlder,
  };
}
