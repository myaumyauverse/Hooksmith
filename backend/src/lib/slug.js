// Why: bin URLs need short, unguessable ids. 4 random bytes = 8 hex chars (~4.3 billion values).
// Collisions are rare but possible, so generation retries against a caller-supplied "exists" check.
// Randomness and the DB lookup are injected so the retry logic is unit-testable without a database.
import { randomBytes as cryptoRandomBytes } from 'node:crypto';
import { AppError } from './AppError.js';

export function generateSlug(randomBytes = cryptoRandomBytes) {
  return randomBytes(4).toString('hex');
}

/**
 * @param {(slug: string) => Promise<boolean>} exists  resolves true if the slug is already taken
 * @param {{ maxAttempts?: number, randomBytes?: Function }} [options]
 */
export async function generateUniqueSlug(exists, { maxAttempts = 5, randomBytes } = {}) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const slug = generateSlug(randomBytes);
    if (!(await exists(slug))) return slug;
  }
  throw new AppError(503, 'SLUG_EXHAUSTED', 'Could not allocate a unique bin id, try again');
}
