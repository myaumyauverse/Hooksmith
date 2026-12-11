import { describe, it, expect, jest } from '@jest/globals';
import { generateSlug, generateUniqueSlug } from '../../src/lib/slug.js';
import { AppError } from '../../src/lib/AppError.js';

// Returns the given byte sequences in order, one per call, to make "random" slugs predictable.
const fakeBytes = (...hexes) => {
  const queue = [...hexes];
  return () => Buffer.from(queue.shift(), 'hex');
};

describe('generateSlug', () => {
  it('produces 8 lowercase hex characters', () => {
    for (let i = 0; i < 100; i += 1) {
      expect(generateSlug()).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('is not trivially repeating', () => {
    const slugs = new Set(Array.from({ length: 1000 }, () => generateSlug()));
    expect(slugs.size).toBe(1000);
  });

  it('hex-encodes the injected random bytes', () => {
    expect(generateSlug(fakeBytes('deadbeef'))).toBe('deadbeef');
  });
});

describe('generateUniqueSlug', () => {
  it('returns the first slug when it is free', async () => {
    const exists = jest.fn(async () => false);
    const slug = await generateUniqueSlug(exists, { randomBytes: fakeBytes('00000001') });
    expect(slug).toBe('00000001');
    expect(exists).toHaveBeenCalledTimes(1);
  });

  it('retries past collisions', async () => {
    const taken = new Set(['aaaaaaaa', 'bbbbbbbb']);
    const exists = jest.fn(async (s) => taken.has(s));
    const slug = await generateUniqueSlug(exists, {
      randomBytes: fakeBytes('aaaaaaaa', 'bbbbbbbb', 'cccccccc'),
    });
    expect(slug).toBe('cccccccc');
    expect(exists).toHaveBeenCalledTimes(3);
  });

  it('gives up after maxAttempts with a 503 AppError', async () => {
    const exists = jest.fn(async () => true);
    const err = await generateUniqueSlug(exists, { maxAttempts: 3 }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ statusCode: 503, code: 'SLUG_EXHAUSTED' });
    expect(exists).toHaveBeenCalledTimes(3);
  });

  it('propagates errors from the exists check (e.g. DB down) instead of retrying', async () => {
    const exists = jest.fn(async () => {
      throw new Error('db down');
    });
    await expect(generateUniqueSlug(exists)).rejects.toThrow('db down');
    expect(exists).toHaveBeenCalledTimes(1);
  });
});
