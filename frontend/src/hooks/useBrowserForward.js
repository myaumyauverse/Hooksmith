// Why: runs "forward from this browser" for one bin. Settings live in localStorage per bin.
// Only requests that arrive after the inbox is ready (or after forwarding is switched on) are sent:
// the backlog and older pages are never re-sent. At most MAX_IN_FLIGHT fetches run at once, and
// more than MAX_PER_MINUTE in a minute switches auto-forwarding off. In-flight fetches are aborted
// on unmount and when the bin changes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { forwardFromBrowser } from '../api/endpoints.js';
import {
  FORWARD_TIMEOUT_MS,
  MAX_IN_FLIGHT,
  MAX_PER_MINUTE,
  buildForwardInit,
  describeForwardError,
  loadForward,
  saveForward,
  validateTarget,
} from '../lib/browserForward.js';

export function useBrowserForward(slug, hookUrl, requests, { ready = true, onTripped } = {}) {
  const [settings, setSettingsState] = useState(() => loadForward(slug));
  // request id → { pending } | { status, latencyMs, at } | { error, latencyMs, at }
  const [results, setResults] = useState({});
  const lastSeq = useRef(null); // newest seq that must not be auto-forwarded
  const queue = useRef([]);
  const inFlight = useRef(0);
  const sentAt = useRef([]);
  const controller = useRef(new AbortController());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const trippedRef = useRef(onTripped);
  trippedRef.current = onTripped;

  useEffect(() => {
    setSettingsState(loadForward(slug));
    setResults({});
    lastSeq.current = null;
    queue.current = [];
    sentAt.current = [];
    const c = new AbortController();
    controller.current = c;
    return () => c.abort();
  }, [slug]);

  const setSettings = useCallback(
    (next) => {
      saveForward(slug, next);
      setSettingsState(next);
    },
    [slug],
  );

  const pump = useCallback(() => {
    while (inFlight.current < MAX_IN_FLIGHT && queue.current.length > 0) {
      const { request, url } = queue.current.shift();
      const { signal } = controller.current;
      inFlight.current += 1;
      setResults((r) => ({ ...r, [request.id]: { pending: true } }));
      forwardFromBrowser(url, buildForwardInit(request), {
        timeoutMs: FORWARD_TIMEOUT_MS,
        signal,
        describeError: describeForwardError,
      }).then((result) => {
        inFlight.current -= 1;
        if (signal.aborted) return;
        setResults((r) => ({ ...r, [request.id]: { ...result, at: Date.now() } }));
        pump();
      });
    }
  }, []);

  const enqueue = useCallback(
    (request, url) => {
      queue.current.push({ request, url });
      pump();
    },
    [pump],
  );

  /** Manual "Forward now" for one request. Returns an error message when the target is unusable. */
  const forwardNow = useCallback(
    (request) => {
      const url = settingsRef.current.url;
      const problem = validateTarget(url, hookUrl);
      if (problem) return problem;
      enqueue(request, url.trim());
      return null;
    },
    [enqueue, hookUrl],
  );

  const enabled = settings.enabled && !validateTarget(settings.url, hookUrl);

  // Auto-forward new arrivals.
  useEffect(() => {
    if (!ready) return;
    const newest = requests.reduce((m, r) => Math.max(m, r.seq ?? 0), 0);
    if (!enabled || lastSeq.current === null) {
      // Baseline: what is already here when the inbox loads. While forwarding is off this keeps
      // moving up, so switching it on starts from "now" and nothing already captured is sent.
      lastSeq.current = Math.max(lastSeq.current ?? 0, newest);
      return;
    }
    const fresh = requests.filter((r) => r.seq > lastSeq.current).sort((a, b) => a.seq - b.seq);
    if (fresh.length === 0) return;
    lastSeq.current = newest;

    const now = Date.now();
    sentAt.current = sentAt.current.filter((t) => now - t < 60_000);
    for (const r of fresh) {
      if (sentAt.current.length >= MAX_PER_MINUTE) {
        setSettings({ ...settingsRef.current, enabled: false });
        trippedRef.current?.();
        return;
      }
      sentAt.current.push(now);
      enqueue(r, settingsRef.current.url.trim());
    }
  }, [requests, ready, enabled, enqueue, setSettings]);

  return { settings, setSettings, enabled, results, forwardNow };
}
