// Why: state for replaying one captured request (sending, last result, API error) kept out of the
// panel. A replay that reached the target but failed (refused, timeout, blocked) is a *result* with
// `error.code`; `apiError` is only for the API refusing the call (bad input, wrong token).
// The last target URL is remembered per bin, so replaying again is one click.
import { useCallback, useEffect, useRef, useState } from 'react';
import { replayRequest } from '../api/endpoints.js';

export const TARGET_KEY_PREFIX = 'hooksmith.replayTarget.';
export const DEFAULT_TARGET = 'http://localhost:3000/webhook';
export const HISTORY_MAX = 50; // same cap as the server

export function loadTarget(slug) {
  try {
    return localStorage.getItem(TARGET_KEY_PREFIX + slug) || DEFAULT_TARGET;
  } catch {
    return DEFAULT_TARGET;
  }
}

function saveTarget(slug, url) {
  try {
    localStorage.setItem(TARGET_KEY_PREFIX + slug, url);
  } catch {
    // Storage disabled: the URL is just not remembered.
  }
}

/** Same shape the server stores in replayHistory, so the list updates without a reload. */
export function toHistoryEntry(targetUrl, result, now = new Date()) {
  return {
    targetUrl,
    status: result.status,
    latencyMs: result.latencyMs,
    error: result.error?.code ?? null,
    responseSnippet: result.bodySnippet,
    replayedAt: now.toISOString(),
  };
}

/**
 * @param {{ slug: string, requestId: string, manageToken?: string,
 *   onReplayed?: (entry: object) => void }} options
 */
export function useReplay({ slug, requestId, manageToken, onReplayed }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [apiError, setApiError] = useState(null);
  const controllerRef = useRef(null);

  // Leaving the request (or the page) cancels a replay still waiting for the server.
  useEffect(() => () => controllerRef.current?.abort(), [requestId]);

  const replay = useCallback(
    async ({ targetUrl, overrideHeaders, overrideBody }) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setRunning(true);
      setApiError(null);
      setResult(null);
      saveTarget(slug, targetUrl);
      const payload = { targetUrl };
      if (overrideHeaders && Object.keys(overrideHeaders).length) {
        payload.overrideHeaders = overrideHeaders;
      }
      if (overrideBody !== undefined) payload.overrideBody = overrideBody;
      try {
        const res = await replayRequest(requestId, payload, manageToken, {
          signal: controller.signal,
        });
        setResult(res);
        onReplayed?.(toHistoryEntry(targetUrl, res));
      } catch (err) {
        if (err.name === 'AbortError') return;
        setApiError(err);
      } finally {
        if (controllerRef.current === controller) setRunning(false);
      }
    },
    [slug, requestId, manageToken, onReplayed],
  );

  return { running, result, apiError, replay };
}
