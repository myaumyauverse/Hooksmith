// Why: all bin lifecycle logic (creation, lookup, public view) in one framework-free place.
import { Bin } from '../models/Bin.js';
import { env } from '../config/env.js';
import { AppError } from '../lib/AppError.js';
import { generateUniqueSlug } from '../lib/slug.js';
import { createManageToken } from '../lib/manageToken.js';
import { EXPIRY_MS, expiresAtFor } from '../lib/retention.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { Job } from '../models/Job.js';
import { Monitor } from '../models/Monitor.js';
import { requestEvents } from '../lib/eventHub.js';
import { pruneBin } from './captureService.js';

const slugExists = async (slug) => Boolean(await Bin.exists({ slug }));

/** The shape clients see: never the manage token hash, signing secret, rule targets, or vars. */
export function toPublicBin(bin) {
  const obj = bin.toObject({ versionKey: false });
  delete obj.manageTokenHash; // select:false hides it on reads, but it is present on a just-created doc
  const { _id, signature = {}, rules = [], vars, ...rest } = obj;
  const { secret, ...signaturePublic } = signature;
  const varKeys =
    vars instanceof Map
      ? [...vars.keys()]
      : vars && typeof vars === 'object'
        ? Object.keys(vars)
        : [];
  return {
    id: String(_id),
    ...rest,
    rulesCount: rules.length,
    varKeys,
    signature: { ...signaturePublic, hasSecret: Boolean(secret) },
    hookUrl: `${env.PUBLIC_BASE_URL}/hook/${obj.slug}`,
  };
}

const aliasTaken = (alias) =>
  new AppError(409, 'ALIAS_TAKEN', `The alias "${alias}" is already in use`);

/**
 * @param {{ name?: string, alias?: string }} input  alias is already validated and lowercased
 * @returns {Promise<{ bin: object, manageToken: string }>} manageToken is shown only this once
 */
export async function createBin({ name, alias } = {}) {
  if (alias && (await slugExists(alias))) throw aliasTaken(alias);
  const slug = alias ?? (await generateUniqueSlug(slugExists));
  const { token, hash } = createManageToken();
  try {
    const bin = await Bin.create({ slug, name, manageTokenHash: hash });
    return { bin: toPublicBin(bin), manageToken: token };
  } catch (err) {
    // Another request took the same slug between the exists() check and the insert; the unique
    // index is the real guarantee, the exists() check only gives a friendlier common-case error.
    if (err?.code === 11000) {
      throw alias
        ? aliasTaken(alias)
        : new AppError(409, 'SLUG_TAKEN', 'Bin id was taken, try again');
    }
    throw err;
  }
}

/** Returns the bin document, or throws 404 if it does not exist or has expired (TTL sweep may lag). */
export async function findActiveBin(slug) {
  const bin = await Bin.findOne({ slug: String(slug).toLowerCase() });
  if (!bin || (bin.expiresAt && bin.expiresAt <= new Date())) {
    throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${slug}" not found or expired`);
  }
  return bin;
}

export async function getPublicBin(slug) {
  return toPublicBin(await findActiveBin(slug));
}

/**
 * Turns {name, response:{status}} into {name, 'response.status'} so a partial update leaves the rest
 * alone. Saving any chaos setting also restarts the chaos hit count, in the same atomic update.
 */
function toSetPaths(patch) {
  const set = {};
  if (patch.name !== undefined) set.name = patch.name;
  for (const group of ['response', 'chaos', 'signature', 'retention', 'redaction']) {
    for (const [key, value] of Object.entries(patch[group] ?? {})) set[`${group}.${key}`] = value;
  }
  if (Object.keys(patch.chaos ?? {}).length > 0) set['chaos.hits'] = 0;
  // A new expiry mode applies from now: the bin lives for that long after this change.
  if (patch.retention?.expiry) set.expiresAt = expiresAtFor(patch.retention.expiry);
  return set;
}

/**
 * Applies an already-validated partial config update.
 * @param {string} slug
 * @param {{ name?: string, response?: object, chaos?: object, signature?: object,
 *           retention?: { maxRequests?: number, expiry?: string } }} patch
 * @returns {Promise<object>} the public bin after the update
 */
export async function updateBin(slug, patch) {
  const now = new Date();
  const bin = await Bin.findOneAndUpdate(
    { slug: String(slug).toLowerCase(), $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
    { $set: toSetPaths(patch) },
    { returnDocument: 'after', runValidators: true },
  );
  if (!bin) throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${slug}" not found or expired`);
  if (patch.retention) await applyRetention(bin, patch.retention);
  return toPublicBin(bin);
}

/**
 * Makes stored requests follow new retention settings: a new expiry is recomputed for every unpinned
 * request from when it was received (one pipeline update, no documents loaded), and a lower cap
 * prunes the oldest unpinned requests now instead of at the next hit.
 */
export async function applyRetention(bin, retention) {
  if (retention.expiry) {
    const ms = EXPIRY_MS[retention.expiry];
    await CapturedRequest.updateMany(
      { binSlug: bin.slug, pinned: false },
      [{ $set: { expiresAt: ms === null ? null : { $add: ['$receivedAt', ms] } } }],
      { updatePipeline: true },
    );
  }
  if (retention.maxRequests) await pruneBin(bin.slug, retention.maxRequests);
}

/**
 * Deletes a bin and everything stored for it. The bin goes first, so the catcher answers 404 at once
 * and no new request or job can be stored for it while the rest is removed. Jobs already running
 * finish on their own: their lock-guarded completion just matches nothing. Open live streams get a
 * `bin-deleted` event and are then closed, so every open tab learns the bin is gone.
 * @returns {Promise<{ deleted: { requests: number, jobs: number } }>}
 */
export async function deleteBin(slug) {
  const key = String(slug).toLowerCase();
  const { deletedCount } = await Bin.deleteOne({ slug: key });
  if (!deletedCount) throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${slug}" not found`);
  const [requests, jobs] = await Promise.all([
    CapturedRequest.deleteMany({ binSlug: key }),
    Job.deleteMany({ binSlug: key }),
    Monitor.deleteMany({ binSlug: key }),
  ]);
  requestEvents.publish(key, { event: 'bin-deleted', data: { slug: key } });
  requestEvents.closeKey(key);
  return { deleted: { requests: requests.deletedCount, jobs: jobs.deletedCount } };
}
