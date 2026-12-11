// Why: HTTP glue for a bin's captured requests.
import * as requestService from '../services/requestService.js';

export async function listRequests(req, res) {
  res.json(await requestService.listRequests(req.params.slug, req.query));
}

export async function clearRequests(req, res) {
  res.json(await requestService.clearRequests(res.locals.bin.slug));
}
