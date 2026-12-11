// Why: turns one incoming webhook into a stored CapturedRequest. Framework-free: the controller passes
// plain values, so this can be tested without HTTP. A capture must never fail because of the body.
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { logger } from '../config/logger.js';
import { parseBody } from '../lib/parseBody.js';

/** Atomic per-bin counter: two simultaneous hits can never get the same seq. */
async function nextSeq(binId) {
  const updated = await Bin.findByIdAndUpdate(
    binId,
    { $inc: { requestCount: 1 } },
    { returnDocument: 'after', projection: { requestCount: 1 } },
  );
  return updated.requestCount;
}

/**
 * Saves the record. If MongoDB rejects the parsed views (odd keys in a sender's JSON or query string),
 * retry without them: rawBody and fullUrl still hold everything that was received.
 */
async function saveRecord(record) {
  try {
    return await CapturedRequest.create(record);
  } catch (err) {
    if (err?.code === 11000) throw err;
    logger.warn(
      { err, binSlug: record.binSlug },
      'Capture rejected, retrying without parsed views',
    );
    return CapturedRequest.create({ ...record, parsedBody: null, query: {} });
  }
}

/**
 * @param {object} bin  Bin document (already checked to exist and be active)
 * @param {{ method: string, path: string, fullUrl: string, query: object, headers: object,
 *           ip?: string, body?: Buffer }} incoming
 * @returns {Promise<object>} the saved CapturedRequest document
 */
export async function captureRequest(bin, incoming) {
  const headers = incoming.headers ?? {};
  const parsed = parseBody(incoming.body, headers['content-type']);
  const seq = await nextSeq(bin._id);

  return saveRecord({
    binSlug: bin.slug,
    seq,
    method: incoming.method,
    path: incoming.path || '/',
    fullUrl: incoming.fullUrl,
    query: incoming.query ?? {},
    headers,
    contentType: headers['content-type'],
    ...parsed,
    ip: incoming.ip,
    userAgent: headers['user-agent'],
    responseStatus: bin.response.status,
  });
}
