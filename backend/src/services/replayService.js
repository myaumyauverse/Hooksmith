// Why: re-send a captured webhook to a target the user picks (usually their own localhost) and show
// what came back. The request goes out only through safeFetch, so it gets the SSRF guard, redirect
// checks, the capped read and the AbortController timeout (one timer for the whole exchange).
// Like safeFetch, this never throws: a failed replay is a result with `error: { code, message }`.
//
// History is appended with one atomic $push, capped by $slice, so two replays at once cannot
// overwrite each other and a request replayed many times cannot grow without bound.
import { performance } from 'node:perf_hooks';
import { logger } from '../config/logger.js';
import { HOP_BY_HOP } from '../lib/headers.js';
import { safeFetch } from '../lib/safeFetch.js';
import { CapturedRequest } from '../models/CapturedRequest.js';

export const REPLAY_TIMEOUT_MS = 10_000;
export const REPLAY_HISTORY_MAX = 50;

// fetch (undici) refuses an Expect header outright; curl adds `Expect: 100-continue` on large bodies.
const REPLAY_DROP = new Set([...HOP_BY_HOP, 'expect']);

/** Captured headers with overrides on top (names lower-cased), minus hop-by-hop headers. */
function buildHeaders(captured, overrides) {
  const merged = {};
  for (const source of [captured, overrides]) {
    for (const [name, value] of Object.entries(source ?? {})) {
      merged[String(name).toLowerCase()] = value;
    }
  }
  for (const name of Object.keys(merged)) {
    if (REPLAY_DROP.has(name)) delete merged[name];
  }
  return merged;
}

function buildBody({ rawBody, isBinary }, overrideBody) {
  if (overrideBody !== undefined && overrideBody !== null) {
    return typeof overrideBody === 'string' ? overrideBody : JSON.stringify(overrideBody);
  }
  if (!rawBody) return undefined;
  return isBinary ? Buffer.from(rawBody, 'base64') : rawBody;
}

async function appendHistory(id, targetUrl, { status, latencyMs, bodySnippet, error }) {
  if (!id) return;
  const entry = {
    targetUrl: typeof targetUrl === 'string' ? targetUrl : null,
    status,
    latencyMs,
    error: error?.code ?? null,
    responseSnippet: bodySnippet,
    replayedAt: new Date(),
  };
  try {
    await CapturedRequest.updateOne(
      { _id: id },
      { $push: { replayHistory: { $each: [entry], $slice: -REPLAY_HISTORY_MAX } } },
    );
  } catch (err) {
    // The replay itself happened; losing its history entry must not hide the result.
    logger.warn({ err, requestId: String(id) }, 'Could not save replay history');
  }
}

/**
 * Re-send a captured request to targetUrl. Never throws.
 * @param {object} capturedRequest  CapturedRequest document or lean object
 * @param {{ targetUrl?: string, overrideHeaders?: object, overrideBody?: unknown }} replay
 * @param {{ timeoutMs?: number, allowPrivate?: boolean, fetchImpl?: Function, lookup?: Function }}
 *   [options]  passed to safeFetch (tests, and later callers with other limits)
 * @returns {Promise<{status: number|null, latencyMs: number, headers: object, bodySnippet: string,
 *   error: null|{code: string, message: string}}>}
 */
export async function replayRequest(
  capturedRequest,
  { targetUrl, overrideHeaders, overrideBody } = {},
  { timeoutMs = REPLAY_TIMEOUT_MS, ...fetchOptions } = {},
) {
  const started = performance.now();
  const failed = (code, message) => ({
    status: null,
    latencyMs: Math.round(performance.now() - started),
    headers: {},
    bodySnippet: '',
    error: { code, message },
  });

  if (!capturedRequest || typeof capturedRequest !== 'object') {
    return failed('INVALID_REQUEST', 'no captured request to replay');
  }

  let result;
  try {
    const res = await safeFetch(targetUrl, {
      ...fetchOptions,
      method: capturedRequest.method || 'GET',
      headers: buildHeaders(capturedRequest.headers, overrideHeaders),
      body: buildBody(capturedRequest, overrideBody),
      timeoutMs,
    });
    const { status, latencyMs, headers, bodySnippet, error } = res;
    result = { status, latencyMs, headers, bodySnippet, error };
  } catch (err) {
    // safeFetch does not throw; this covers bad input such as a body that cannot be stringified.
    result = failed('REPLAY_FAILED', err?.message || 'replay failed');
  }

  await appendHistory(capturedRequest._id, targetUrl, result);
  return result;
}
