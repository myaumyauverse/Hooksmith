// Why: all bin lifecycle logic (creation, lookup, public view) in one framework-free place.
import { Bin } from '../models/Bin.js';
import { env } from '../config/env.js';
import { AppError } from '../lib/AppError.js';
import { generateUniqueSlug } from '../lib/slug.js';
import { createManageToken } from '../lib/manageToken.js';

const slugExists = async (slug) => Boolean(await Bin.exists({ slug }));

/** The shape clients see: never the manage token hash, never the signing secret itself. */
export function toPublicBin(bin) {
  const obj = bin.toObject({ versionKey: false });
  delete obj.manageTokenHash; // select:false hides it on reads, but it is present on a just-created doc
  const { _id, signature = {}, ...rest } = obj;
  const { secret, ...signaturePublic } = signature;
  return {
    id: String(_id),
    ...rest,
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
  for (const group of ['response', 'chaos', 'signature']) {
    for (const [key, value] of Object.entries(patch[group] ?? {})) set[`${group}.${key}`] = value;
  }
  if (Object.keys(patch.chaos ?? {}).length > 0) set['chaos.hits'] = 0;
  return set;
}

/**
 * Applies an already-validated partial config update.
 * @param {string} slug
 * @param {{ name?: string, response?: object, chaos?: object, signature?: object }} patch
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
  return toPublicBin(bin);
}
