// Why: turns one incoming webhook into a stored CapturedRequest. Framework-free: the controller passes
// plain values, so this can be tested without HTTP. A capture must never fail because of the body.
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { logger } from '../config/logger.js';
import { AppError } from '../lib/AppError.js';
import { parseBody } from '../lib/parseBody.js';
import { requestEvents } from '../lib/eventHub.js';
import { buildResponse } from './responseService.js';
import { verify as verifySignature } from './signatureService.js';
import { expiresAtFor } from '../lib/retention.js';
import { redactRecord } from '../lib/redact.js';
import { toPublicRequest } from './requestService.js';
import { enqueueMatchingRules } from './ruleService.js';

/**
 * Atomic per-bin counters: two simultaneous hits can never get the same seq or chaos hit number.
 * @param {*} binId
 * Activity also slides the bin's expiry forward (retention.expiry counted from the last hit), in the
 * same atomic update.
 * @param {{ chaosHit?: boolean, expiry?: string }} [options]  chaosHit: count this hit toward chaos
 *   (false for test webhooks and CORS preflights, which must not use up a "fail the first N" slot);
 *   expiry: the bin's retention.expiry, to slide its expiresAt
 * @returns {Promise<{ seq: number, chaosHit: number|null }>}
 */
export async function nextSeq(binId, { chaosHit = false, expiry } = {}) {
  const inc = chaosHit ? { requestCount: 1, 'chaos.hits': 1 } : { requestCount: 1 };
  const update = { $inc: inc };
  if (expiry) update.$set = { expiresAt: expiresAtFor(expiry) };
  const updated = await Bin.findByIdAndUpdate(binId, update, {
    returnDocument: 'after',
    projection: { requestCount: 1, 'chaos.hits': 1 },
  });
  // The bin was found moments ago, but the TTL sweep or a DELETE may have removed it since.
  if (!updated) throw new AppError(404, 'BIN_NOT_FOUND', 'Bin not found or expired');
  return { seq: updated.requestCount, chaosHit: chaosHit ? updated.chaos.hits : null };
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
 * The signature check for a bin that has it on, run on the exact bytes received (the stored rawBody is
 * text, so bytes that are not valid UTF-8 would not survive the round trip). verify() never throws.
 */
function signatureCheck(bin, headers, body) {
  const config = bin.signature?.toObject?.() ?? bin.signature;
  if (!config?.enabled) return undefined;
  return verifySignature({
    rawBody: Buffer.isBuffer(body) ? body : Buffer.alloc(0),
    headers,
    config,
  });
}

/**
 * Parses, checks signatures on raw bytes, and redacts sensitive fields before rule evaluation, DB
 * write, or SSE broadcast.
 */
export function prepareIncoming(bin, incoming) {
  const headers = incoming.headers ?? {};
  const parsed = parseBody(incoming.body, headers['content-type']);
  return redactRecord(
    {
      binSlug: bin.slug,
      method: incoming.method,
      path: incoming.path || '/',
      fullUrl: incoming.fullUrl,
      query: incoming.query ?? {},
      headers,
      contentType: headers['content-type'],
      ...parsed,
      ip: incoming.ip,
      userAgent: headers['user-agent'],
      signature: signatureCheck(bin, headers, incoming.body),
    },
    bin.redaction?.toObject?.() ?? bin.redaction,
  );
}

/**
 * Persists a prepared record for `seq`, publishes SSE, and prunes the bin if over its cap.
 */
export async function storePrepared(bin, prepared, seq, outcome = {}) {
  const record = {
    ...prepared,
    binSlug: bin.slug,
    seq,
    responseStatus:
      outcome.responseStatus === undefined ? buildResponse(bin).status : outcome.responseStatus,
    responseLatencyMs: outcome.responseLatencyMs ?? 0,
    chaosTriggered: outcome.chaosTriggered ?? false,
    chaosReason: outcome.chaosReason ?? null,
    pending: Boolean(outcome.pending),
    pendingUntil: outcome.pendingUntil ?? null,
    expiresAt: expiresAtFor(bin.retention?.expiry),
  };
  const saved = await saveRecord(record);

  // After the write, so a stream never shows a request the database does not have. The event id is
  // the seq, which is what a reconnecting client sends back as Last-Event-ID.
  // Skipped when nobody is watching, so a busy bin does not copy every document for no one.
  if (requestEvents.count(bin.slug) > 0) {
    requestEvents.publish(bin.slug, {
      event: 'request',
      id: seq,
      data: toPublicRequest(saved.toObject()),
    });
  }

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

/**
 * Stores one hit whose seq was already taken with nextSeq, then prunes the bin if it is over its cap.
 */
export async function storeRequest(bin, incoming, seq, outcome = {}) {
  return storePrepared(bin, prepareIncoming(bin, incoming), seq, outcome);
}

/** Takes the next seq and stores the hit with the bin's configured response (used by test webhooks). */
export async function captureRequest(bin, incoming) {
  const { seq } = await nextSeq(bin._id, { expiry: bin.retention?.expiry });
  const saved = await storeRequest(bin, incoming, seq);
  // A test webhook is a dry run of the real thing, so its async rule actions run too.
  await enqueueMatchingRules(bin, saved);
  return saved;
}
