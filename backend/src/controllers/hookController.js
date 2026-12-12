// Why: HTTP glue for the catcher. Takes the hit's seq, stores the request with the outcome, then sends
// the bin's configured response (or the chaos failure) after the configured delay.
import * as captureService from '../services/captureService.js';
import * as chaosService from '../services/chaosService.js';
import { computeDelay, sleep } from '../lib/delay.js';
import { heldConnections } from '../lib/heldConnections.js';
import {
  buildPreflightHeaders,
  buildResponse,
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
  const chaos = chaosService.decide({ hitNumber: chaosHit, chaos: bin.chaos ?? {} });
  const response =
    chaos.fail && !chaos.drop ? chaosResponse(buildResponse(bin), chaos) : buildResponse(bin);
  const delayMs = computeDelay(bin.response ?? {});

  // Only a delayed response holds a socket open, so only those take a slot.
  const release = delayMs > 0 ? heldConnections.acquire(bin.slug) : null;
  if (delayMs > 0 && !release) {
    // Still captured: the sender did deliver this webhook, it just is not being held.
    await captureService.storeRequest(bin, incoming, seq, { responseStatus: 503 });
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
    // Stored before the delay, so the request shows up in the inbox while the caller is still waiting.
    const record = await captureService.storeRequest(bin, incoming, seq, {
      responseStatus: chaos.drop ? null : response.status,
      responseLatencyMs: delayMs,
      chaosTriggered: chaos.fail,
      chaosReason: chaos.reason,
    });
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
      // A chaos failure is a fixed error body, never a template.
      .send(chaos.fail ? response.body : renderBody(bin, response.body, record));
  } finally {
    hangUp.done();
    release?.();
  }
}
