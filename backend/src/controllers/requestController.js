// Why: HTTP glue for a bin's captured requests.
import * as requestService from '../services/requestService.js';
import * as replayService from '../services/replayService.js';

export async function listRequests(req, res) {
  res.json(await requestService.listRequests(req.params.slug, req.query));
}

export async function clearRequests(req, res) {
  res.json(await requestService.clearRequests(res.locals.bin.slug));
}

// A replay that reached no answer (refused, timed out, blocked) is still a 200: the replay ran and
// its outcome, including the error code, is the result. 4xx is only for bad input or auth.
export async function replayRequest(req, res) {
  res.json(await replayService.replayRequest(res.locals.capturedRequest, req.body));
}

export async function getCurl(req, res) {
  res.json(await requestService.getCurl(req.params.id, req.query.bin));
}

export async function diffRequests(req, res) {
  const { bin, a, b } = req.query;
  res.json(await requestService.diffInBin(bin, a, b));
}

export async function verifySignature(req, res) {
  res.json(
    requestService.verifyStoredSignature(res.locals.capturedRequest, res.locals.bin, req.body),
  );
}

export async function updateRequest(req, res) {
  const request = await requestService.updateRequest(
    res.locals.capturedRequest,
    res.locals.bin,
    req.body,
  );
  res.json({ request });
}

export async function deleteRequest(req, res) {
  res.json(await requestService.deleteRequest(res.locals.capturedRequest, res.locals.bin));
}
