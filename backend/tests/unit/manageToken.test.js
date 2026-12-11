import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import {
  createManageToken,
  hashManageToken,
  verifyManageToken,
} from '../../src/lib/manageToken.js';

describe('manage token', () => {
  it('creates a 64-hex token and its SHA-256 hash', () => {
    const { token, hash } = createManageToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
  });

  it('creates a different token every time', () => {
    expect(createManageToken().token).not.toBe(createManageToken().token);
  });

  it('verifies the right token and rejects a wrong one', () => {
    const { token, hash } = createManageToken();
    expect(verifyManageToken(token, hash)).toBe(true);
    expect(verifyManageToken(`${token.slice(0, -1)}0`, hash)).toBe(token.endsWith('0'));
    expect(verifyManageToken('nope', hash)).toBe(false);
  });

  it('rejects missing or non-string input without throwing', () => {
    const hash = hashManageToken('x');
    expect(verifyManageToken(undefined, hash)).toBe(false);
    expect(verifyManageToken('', hash)).toBe(false);
    expect(verifyManageToken(['x'], hash)).toBe(false);
    expect(verifyManageToken('x', undefined)).toBe(false);
  });
});
