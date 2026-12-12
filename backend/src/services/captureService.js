// Why: turns one incoming webhook into a stored CapturedRequest. Framework-free: the controller passes
// plain values, so this can be tested without HTTP. A capture must never fail because of the body.
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { logger } from '../config/logger.js';
import { AppError } from '../lib/AppError.js';
import { parseBody } from '../lib/parseBody.js';
import { buildResponse } from './responseService.js';

/** Atomic per-bin counter: two simultaneous hits can never get the same seq. */
async function nextSeq(binId) {
  const updated = await Bin.findByIdAndUpdate(
    binId,
    { $inc: { requestCount: 1 } },
    { returnDocument: 'after', projection: { requestCount: 1 } },
  );
  // The bin was found moments ago, but the TTL sweep or a DELETE may have removed it since.
  if (!updated) throw new AppError(404, 'BIN_NOT_FOUND', 'Bin not found or expired');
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
 * Keeps at most `maxRequests` unpinned requests per bin by deleting the oldest. Pinned requests are
 * never pruned and do not count toward the cap (pinning means "keep this").
 * Finds the seq of the newest request that falls outside the cap, then deletes it and everything older
 * in one deleteMany, instead of loading and deleting documents one by one.
 */
export async function pruneBin(binSlug, maxRequests) {
  const boundary = await CapturedRequest.findOne({ binSlug, pinned: false })
    .sort({ seq: -1 })
    .skip(maxRequests)
    .select({ seq: 1 })
    .lean();
  if (!boundary) return 0;
  const { deletedCount } = await CapturedRequest.deleteMany({
    binSlug,
    pinned: false,
    seq: { $lte: boundary.seq },
  });
  return deletedCount;
}

/**
 * @param {object} bin  Bin document (already checked to exist and be active)
 * @param {{ method: string, path: string, fullUrl: string, query: object, headers: object,
 *           ip?: string, body?: Buffer, responseStatus?: number }} incoming
 * @returns {Promise<object>} the saved CapturedRequest document
 */
export async function captureRequest(bin, incoming) {
  const headers = incoming.headers ?? {};
  const parsed = parseBody(incoming.body, headers['content-type']);
  const seq = await nextSeq(bin._id);

  const saved = await saveRecord({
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
    // The status actually sent (the catcher passes it); falls back to the config for direct callers.
    responseStatus: incoming.responseStatus ?? buildResponse(bin).status,
  });

  // seq counts every hit ever, so while it is within the cap there cannot be too many stored.
  const { maxRequests } = bin.retention;
  if (seq > maxRequests) {
    // The webhook is already stored; a failed cleanup must not turn its response into an error.
    await pruneBin(bin.slug, maxRequests).catch((err) =>
      logger.error({ err, binSlug: bin.slug }, 'Pruning failed'),
    );
  }
  return saved;
}
