// Why: HTTP glue for the catcher. Takes the hit's seq, stores the request with the outcome, then sends
// the bin's configured response, after the configured delay. Chaos joins this pipeline later in M5.
import * as captureService from '../services/captureService.js';
import { computeDelay, sleep } from '../lib/delay.js';
import { buildPreflightHeaders, buildResponse, isPreflight } from '../services/responseService.js';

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
 * Waits ms unless the caller disconnects first. res 'close' fires when the connection goes away;
 * req 'close' would not do, since Node emits it as soon as the request body has been read.
 * @returns {Promise<boolean>} false when the caller is gone and nothing should be sent
 */
async function holdFor(res, ms) {
  const controller = new AbortController();
  const onClose = () => controller.abort();
  res.once('close', onClose);
  try {
    return await sleep(ms, controller.signal);
  } finally {
    res.off('close', onClose);
  }
}

export async function catchHook(req, res) {
  const { bin } = res.locals;
  const incoming = toIncoming(req);
  const seq = await captureService.nextSeq(bin._id);

  // Answered at once, without chaos or delay: a browser only sends the real request after this.
  if (isPreflight(bin, req.method, req.headers)) {
    await captureService.storeRequest(bin, incoming, seq, { responseStatus: 204 });
    res.status(204).set(buildPreflightHeaders(req.headers)).end();
    return;
  }

  const response = buildResponse(bin);
  const delayMs = computeDelay(bin.response ?? {});
  // Stored before the delay, so the request shows up in the inbox while the caller is still waiting.
  await captureService.storeRequest(bin, incoming, seq, {
    responseStatus: response.status,
    responseLatencyMs: delayMs,
  });
  if (delayMs > 0 && !(await holdFor(res, delayMs))) return;
  res.status(response.status).set(response.headers).type(response.contentType).send(response.body);
}
