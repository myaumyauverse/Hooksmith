// Why: HTTP glue for the catcher. Takes the hit's seq, stores the request with the outcome, then sends
// the bin's configured response (or the chaos failure) after the configured delay.
import * as captureService from '../services/captureService.js';
import * as chaosService from '../services/chaosService.js';
import { enqueueMatchingRules } from '../services/ruleService.js';
import { matchingRules } from '../services/ruleEngine.js';
import { computeDelay, sleep } from '../lib/delay.js';
import { heldConnections } from '../lib/heldConnections.js';
import { requestEvents } from '../lib/eventHub.js';
import { finalizePending, holdRegistry } from '../services/holdRespondService.js';
import { toPublicRequest } from '../services/requestService.js';
import {
  buildPreflightHeaders,
  buildResponse,
  buildRuleResponse,
  isPreflight,
  renderBody,
} from '../services/responseService.js';

const toIncoming = (req) => ({
  method: req.method,
  // For /hook/:slug/* Express puts the wildcard part in params[0].
  path: `/${req.params[0] ?? ''}`,
  fullUrl: req.originalUrl,
  query: req.query,
  headers: req.headers,
  ip: req.ip,
  body: req.body,
});

/**
 * An AbortSignal that fires when the caller's connection goes away. res 'close' is the right event:
 * req 'close' would not do, since Node emits it as soon as the request body has been read. Taken
 * before any await, so a hang-up during the DB write is not missed; done() removes the listener.
 */
function watchHangUp(res) {
  const controller = new AbortController();
  const onClose = () => controller.abort();
  res.once('close', onClose);
  return { signal: controller.signal, done: () => res.off('close', onClose) };
}

/** The failure sent instead of the configured response; keeps its headers (CORS, custom). */
const chaosResponse = (base, chaos) => ({
  ...base,
  status: chaos.status,
  contentType: 'application/json',
  body: JSON.stringify({ ok: false, chaos: chaos.reason }),
});

// How long a shed caller should wait before retrying: held responses last at most 30s.
export const HELD_RETRY_AFTER_S = 5;

function firstRespondAction(rules) {
  for (const rule of rules) {
    const action = (rule.actions ?? []).find((a) => a.type === 'respond');
    if (action) return action;
  }
  return null;
}

export async function catchHook(req, res) {
  const { bin } = res.locals;
  const incoming = toIncoming(req);

  // Answered at once, without chaos or delay: a browser only sends the real request after this.
  if (isPreflight(bin, req.method, req.headers)) {
    const { seq } = await captureService.nextSeq(bin._id, { expiry: bin.retention?.expiry });
    await captureService.storeRequest(bin, incoming, seq, { responseStatus: 204 });
    res.status(204).set(buildPreflightHeaders(req.headers)).end();
    return;
  }

  const { seq, chaosHit } = await captureService.nextSeq(bin._id, {
    chaosHit: true,
    expiry: bin.retention?.expiry,
  });
  const prepared = captureService.prepareIncoming(bin, incoming);
  let matched = [];
  try {
    matched = matchingRules(bin.rules, { ...prepared, seq });
  } catch {
    matched = [];
  }
  const respondAction = firstRespondAction(matched);

  const chaos = chaosService.decide({ hitNumber: chaosHit, chaos: bin.chaos ?? {} });
  const baseResponse = buildResponse(bin);
  const response =
    chaos.fail && !chaos.drop
      ? chaosResponse(baseResponse, chaos)
      : respondAction
        ? buildRuleResponse(bin, respondAction, { ...prepared, seq })
        : baseResponse;
  const delayMs = computeDelay(bin.response ?? {});
  const listenSeconds =
    !chaos.fail && !respondAction ? Number(bin.response?.listenSeconds ?? 0) : 0;
  const holdsSlot = delayMs > 0 || listenSeconds > 0;

  // Only a delayed or held (listenSeconds) response keeps a socket open, so only those take a slot.
  const release = holdsSlot ? heldConnections.acquire(bin.slug) : null;
  if (holdsSlot && !release) {
    // Still captured: the sender did deliver this webhook, it just is not being held.
    const shed = await captureService.storePrepared(bin, prepared, seq, { responseStatus: 503 });
    // The webhook was delivered and stored, so its rules still run.
    if (matched.length > 0) await enqueueMatchingRules(bin, shed, matched);
    res
      .status(503)
      .set(response.headers)
      .set('Retry-After', String(HELD_RETRY_AFTER_S))
      .json({
        error: {
          code: 'TOO_MANY_HELD_CONNECTIONS',
          message: 'Too many delayed responses are open right now, retry shortly',
        },
      });
    return;
  }

  const hangUp = watchHangUp(res);
  try {
    if (listenSeconds > 0) {
      const timeoutMs = listenSeconds * 1000;
      const pendingUntil = new Date(Date.now() + timeoutMs);
      const startedAt = Date.now();
      const record = await captureService.storePrepared(bin, prepared, seq, {
        pending: true,
        pendingUntil,
        responseStatus: null,
        responseLatencyMs: null,
      });
      // Register waiter before notifying SSE listeners so instant manual replies find the slot.
      const waitOutcome = holdRegistry.hold(record._id, timeoutMs, hangUp.signal);
      requestEvents.publish(bin.slug, {
        event: 'pending',
        data: toPublicRequest(record.toObject({ versionKey: false })),
      });
      if (matched.length > 0) await enqueueMatchingRules(bin, record, matched);

      const outcome = await waitOutcome;
      const latencyMs = Math.max(0, Date.now() - startedAt);
      if (outcome.kind === 'aborted') {
        await finalizePending(record._id, bin.slug, {
          responseStatus: null,
          responseLatencyMs: latencyMs,
        }).catch(() => {});
        return;
      }
      if (outcome.kind === 'resolved') {
        const { reply } = outcome;
        res.status(reply.status).set(reply.headers).type(reply.contentType).send(reply.body);
        return;
      }
      await finalizePending(record._id, bin.slug, {
        responseStatus: response.status,
        responseLatencyMs: latencyMs,
      }).catch(() => {});
      res
        .status(response.status)
        .set(response.headers)
        .type(response.contentType)
        .send(renderBody(bin, response.body, record));
      return;
    }

    // Stored before the delay, so the request shows up in the inbox while the caller is still waiting.
    const record = await captureService.storePrepared(bin, prepared, seq, {
      responseStatus: chaos.drop ? null : response.status,
      responseLatencyMs: delayMs,
      chaosTriggered: chaos.fail,
      chaosReason: chaos.reason,
    });
    // Enqueue async actions durably before responding; errors are logged and never fail capture.
    if (matched.length > 0) await enqueueMatchingRules(bin, record, matched);
    // sleep returns false at once if the caller already hung up; nothing is sent then.
    if (delayMs > 0 && !(await sleep(delayMs, hangUp.signal))) return;
    if (chaos.drop) {
      // Simulates a crashed or unreachable receiver: the caller gets a reset, no status, no body.
      res.socket?.destroy();
      return;
    }
    res
      .status(response.status)
      .set(response.headers)
      .type(response.contentType)
      // A chaos failure or respond-rule reply is already final; default responses render templates.
      .send(chaos.fail || respondAction ? response.body : renderBody(bin, response.body, record));
  } finally {
    hangUp.done();
    release?.();
  }
}
