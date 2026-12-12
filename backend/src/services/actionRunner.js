// Why: executes queued M11 async rule actions (`forward`, `http_request`, `notify`) strictly
// through safeFetch, records outcomes on CapturedRequest.actionResults, and emits SSE updates.
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { logger } from '../config/logger.js';
import { requestEvents } from '../lib/eventHub.js';
import { safeFetch } from '../lib/safeFetch.js';
import { buildContext, render } from '../lib/templating.js';
import { sendNotification } from './notifyService.js';
import { toPublicRequest } from './requestService.js';

const ACTION_RESULTS_MAX = 50;

function bodyFromRequest(request) {
  if (!request.rawBody) return undefined;
  return request.isBinary ? Buffer.from(request.rawBody, 'base64') : request.rawBody;
}

function forwardHeaders(rawHeaders) {
  const out = {};
  for (const [k, v] of Object.entries(rawHeaders ?? {})) {
    if (String(k).toLowerCase() === 'expect') continue;
    out[k] = v;
  }
  return out;
}

function renderHeaders(headerList, ctx) {
  const out = {};
  if (!Array.isArray(headerList)) return out;
  for (const { key, value } of headerList) {
    if (key) out[key] = render(String(value ?? ''), ctx);
  }
  return out;
}

function toOutcome(res) {
  if (res.error) {
    return {
      ok: false,
      status: res.status,
      latencyMs: res.latencyMs,
      error: `${res.error.code}: ${res.error.message}`,
    };
  }
  if (res.status >= 400) {
    return {
      ok: false,
      status: res.status,
      latencyMs: res.latencyMs,
      error: `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    status: res.status,
    latencyMs: res.latencyMs,
    error: null,
  };
}

async function recordActionResult(requestId, binSlug, entry) {
  try {
    const updated = await CapturedRequest.findByIdAndUpdate(
      requestId,
      {
        $push: {
          actionResults: {
            $each: [entry],
            $slice: -ACTION_RESULTS_MAX,
          },
        },
      },
      { returnDocument: 'after', lean: true },
    );
    if (updated && requestEvents.count(binSlug) > 0) {
      requestEvents.publish(binSlug, { event: 'updated', data: toPublicRequest(updated) });
    }
  } catch (err) {
    logger.warn({ err, requestId }, 'Failed to record actionResult');
  }
}

/**
 * Executes one queued job. Returns `{ ok, status, latencyMs, error }` without throwing.
 */
export async function runAction(job, { safeFetchOpts = {} } = {}) {
  const [captured, bin] = await Promise.all([
    CapturedRequest.findById(job.requestId).lean(),
    Bin.findOne({ slug: job.binSlug }).lean(),
  ]);
  if (!captured) {
    // Cleared, deleted or expired: no retry can bring it back.
    return {
      ok: false,
      terminal: true,
      status: null,
      latencyMs: 0,
      error: 'Captured request was deleted',
    };
  }

  const action = job.action ?? {};
  const ctx = buildContext(captured, bin);
  let outcome;

  if (action.type === 'forward') {
    const res = await safeFetch(action.targetUrl, {
      method: captured.method,
      headers: forwardHeaders(captured.headers),
      body: bodyFromRequest(captured),
      ...safeFetchOpts,
    });
    outcome = toOutcome(res);
  } else if (action.type === 'http_request') {
    const url = render(String(action.url ?? ''), ctx);
    const headers = renderHeaders(action.headers, ctx);
    const method = String(action.method ?? 'POST').toUpperCase();
    const body =
      method === 'GET' || method === 'HEAD' ? undefined : render(String(action.body ?? ''), ctx);
    const res = await safeFetch(url, { method, headers, body, ...safeFetchOpts });
    outcome = toOutcome(res);
  } else if (action.type === 'notify') {
    const webhookUrl = render(String(action.webhookUrl ?? ''), ctx);
    const message = render(String(action.message ?? ''), ctx);
    outcome = await sendNotification(
      { webhookUrl, provider: action.provider, message },
      safeFetchOpts,
    );
  } else {
    outcome = { ok: false, status: null, latencyMs: 0, error: `Unknown action: ${action.type}` };
  }

  await recordActionResult(job.requestId, job.binSlug, {
    ruleId: job.ruleId,
    actionType: action.type,
    status: outcome.status,
    latencyMs: outcome.latencyMs,
    error: outcome.error,
    at: new Date(),
  });

  return outcome;
}
