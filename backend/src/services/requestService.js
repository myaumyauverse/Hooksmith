// Why: reading and clearing a bin's captured requests.
//
// Pagination uses the per-bin `seq` as the cursor ("give me requests older than seq N"), not skip/offset:
// new webhooks arriving while someone pages would shift offsets and show duplicates, and skip gets slower
// the deeper you go. seq is unique per bin and backed by the {binSlug, seq} index, so each page is one
// index range scan. receivedAt could tie between two requests in the same millisecond; seq cannot.
import { env } from '../config/env.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { AppError } from '../lib/AppError.js';
import { buildCurl } from '../lib/curlBuilder.js';
import { buildRequestFilter } from '../lib/requestFilter.js';
import { requestEvents } from '../lib/eventHub.js';
import { findActiveBin } from './binService.js';
import { diffRequests } from './diffService.js';
import { storedBodyBytes, verify } from './signatureService.js';

/** Lean document -> API shape: `id` instead of `_id`, no `__v`. */
export function toPublicRequest({ _id, __v, ...rest }) {
  return { id: String(_id), ...rest };
}

// Bounds a filtered scan (see lib/requestFilter.js); a timeout surfaces as 503 SEARCH_TIMEOUT.
export const QUERY_MAX_MS = 2000;

export function searchTimeout(err) {
  if (err?.code === 50 || err?.codeName === 'MaxTimeMSExpired') {
    return new AppError(503, 'SEARCH_TIMEOUT', 'The search took too long; narrow it down');
  }
  return err;
}

/**
 * @param {string} slug
 * @param {{ limit: number, cursor?: number, sort?: 'asc'|'desc', q?: string, method?: string[],
 *           status?: string, since?: Date, until?: Date, pinned?: boolean, tag?: string }} query
 *   cursor = seq of the last item already shown
 * @returns {Promise<{ items: object[], nextCursor: number|null }>} newest first unless sort=asc
 */
export async function listRequests(slug, query) {
  const bin = await findActiveBin(slug);
  const { filter, sort } = buildRequestFilter(bin.slug, query);
  const { limit } = query;

  // Fetch one extra to know whether another page exists without a separate count query.
  const docs = await CapturedRequest.find(filter)
    .sort(sort)
    .limit(limit + 1)
    .maxTimeMS(QUERY_MAX_MS)
    .lean()
    .catch((err) => {
      throw searchTimeout(err);
    });
  const items = docs.slice(0, limit).map(toPublicRequest);
  const nextCursor = docs.length > limit ? items[items.length - 1].seq : null;
  return { items, nextCursor };
}

/**
 * Requests with seq greater than afterSeq, oldest first: what a live stream missed while disconnected.
 * @returns {Promise<object[]>}
 */
export async function listSince(slug, afterSeq, limit) {
  const docs = await CapturedRequest.find({ binSlug: slug, seq: { $gt: afterSeq } })
    .sort({ seq: 1 })
    .limit(limit)
    .lean();
  return docs.map(toPublicRequest);
}

/**
 * Deletes every captured request of the bin. requestCount is kept so seq keeps increasing.
 * Open live streams are told, so every open tab empties its list, not only the one that cleared.
 */
export async function clearRequests(slug) {
  const { deletedCount } = await CapturedRequest.deleteMany({ binSlug: slug });
  requestEvents.publish(slug, { event: 'cleared', data: { deleted: deletedCount } });
  return { deleted: deletedCount };
}

/**
 * One request, only if it belongs to the given bin. Request ids are ObjectIds, which can be guessed
 * from a neighbouring id (timestamp + per-process random + counter), so read-only routes by id also
 * require the bin's slug, the same read secret the request list uses.
 * @returns {Promise<object>} lean document
 */
export async function getRequestInBin(id, slug) {
  const bin = await findActiveBin(slug);
  const doc = await CapturedRequest.findOne({ _id: id, binSlug: bin.slug }).lean();
  if (!doc) throw new AppError(404, 'REQUEST_NOT_FOUND', 'Request not found in this bin');
  return doc;
}

/** "Copy as cURL": the command re-sends the request to this server's hook URL. */
export async function getCurl(id, slug) {
  const doc = await getRequestInBin(id, slug);
  return { curl: buildCurl(doc, env.PUBLIC_BASE_URL) };
}

/** Structural diff of two requests of the same bin: {added, removed, changed, unchanged, headerDiff}. */
export async function diffInBin(slug, idA, idB) {
  const [a, b] = await Promise.all([getRequestInBin(idA, slug), getRequestInBin(idB, slug)]);
  return diffRequests(a, b);
}

/**
 * Ad-hoc check with the bin's saved settings, overridden by any sent in `overrides` (e.g. trying a
 * secret before saving it). Nothing is stored. Uses the stored body, so a body that was not valid
 * UTF-8 (rare: such bodies are usually stored as binary) can report a mismatch the live check did not.
 */
export function verifyStoredSignature(captured, bin, overrides) {
  const saved = bin.signature?.toObject?.() ?? bin.signature ?? {};
  return verify({
    rawBody: storedBodyBytes(captured),
    headers: captured.headers,
    config: { ...saved, ...overrides },
  });
}
