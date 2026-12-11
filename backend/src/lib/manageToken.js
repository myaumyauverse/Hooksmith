// Why: bins have no user accounts, so ownership is proven with a secret "manage token" returned once at
// creation. Only its SHA-256 hash is stored: a database leak does not hand out working tokens.
// SHA-256 (not bcrypt) is enough because the token is 256 random bits, not a guessable password.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashManageToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/** @returns {{ token: string, hash: string }} token goes to the client once; hash goes to the DB */
export function createManageToken() {
  const token = randomBytes(32).toString('hex');
  return { token, hash: hashManageToken(token) };
}

/** Constant-time check so response timing does not reveal how much of the token matched. */
export function verifyManageToken(token, storedHash) {
  if (typeof token !== 'string' || !token || typeof storedHash !== 'string') return false;
  const given = Buffer.from(hashManageToken(token), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return given.length === stored.length && timingSafeEqual(given, stored);
}
