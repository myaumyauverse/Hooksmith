// Why: HTTP glue for the catcher. Reads the request into plain values for captureService, then sends
// the bin's configured response. Templating, delay and chaos join this pipeline in later milestones.
import * as captureService from '../services/captureService.js';
import { buildResponse } from '../services/responseService.js';

export async function catchHook(req, res) {
  const { bin } = res.locals;
  const response = buildResponse(bin);
  await captureService.captureRequest(bin, {
    method: req.method,
    // For /hook/:slug/* Express puts the wildcard part in params[0].
    path: `/${req.params[0] ?? ''}`,
    fullUrl: req.originalUrl,
    query: req.query,
    headers: req.headers,
    ip: req.ip,
    body: req.body,
    responseStatus: response.status,
  });

  res.status(response.status).type(response.contentType).send(response.body);
}
