// Why: HTTP glue for a bin's captured requests.
import { logger } from '../config/logger.js';
import * as requestService from '../services/requestService.js';
import * as replayService from '../services/replayService.js';
import * as holdRespondService from '../services/holdRespondService.js';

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

export async function respondRequest(req, res) {
  res.json(
    await holdRespondService.respondToRequest(res.locals.capturedRequest, res.locals.bin, req.body),
  );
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

/**
 * Streams the export. Errors before the first byte go to the error handler as usual; after that the
 * status is already sent, so the connection is cut and the download shows as failed, not as complete.
 */
export async function exportRequests(req, res) {
  const { format, ...filters } = req.query;
  const { filename, contentType, chunks } = await requestService.exportRequests(
    req.params.slug,
    format,
    filters,
  );
  let started = false;
  try {
    for await (const chunk of chunks) {
      if (!started) {
        res.status(200).set({
          'Content-Type': contentType,
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        });
        started = true;
      }
      if (res.destroyed) return;
      if (!res.write(chunk)) await new Promise((resolve) => res.once('drain', resolve));
    }
    res.end();
  } catch (err) {
    if (!started) throw err;
    logger.error({ err, binSlug: req.params.slug }, 'Export failed mid-stream');
    res.destroy(err);
  }
}
