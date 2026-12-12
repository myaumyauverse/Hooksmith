// Why: HTTP glue for the catcher. Takes the hit's seq, stores the request with the outcome, then sends
// the bin's configured response. Delay and chaos join this pipeline in the next commits.
import * as captureService from '../services/captureService.js';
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
  await captureService.storeRequest(bin, incoming, seq, { responseStatus: response.status });
  res.status(response.status).set(response.headers).type(response.contentType).send(response.body);
}
