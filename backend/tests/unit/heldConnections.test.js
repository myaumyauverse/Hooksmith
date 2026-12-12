import { describe, it, expect } from '@jest/globals';
import { createHoldLimiter } from '../../src/lib/heldConnections.js';

describe('createHoldLimiter', () => {
  it('caps held responses per bin', () => {
    const limiter = createHoldLimiter({ global: 10, perBin: 2 });
    expect(limiter.acquire('a')).toEqual(expect.any(Function));
    expect(limiter.acquire('a')).toEqual(expect.any(Function));
    expect(limiter.acquire('a')).toBeNull();
    expect(limiter.acquire('b')).toEqual(expect.any(Function));
    expect(limiter.count('a')).toEqual({ total: 3, bin: 2 });
  });

  it('caps held responses across all bins', () => {
    const limiter = createHoldLimiter({ global: 2, perBin: 5 });
    limiter.acquire('a');
    limiter.acquire('b');
    expect(limiter.acquire('c')).toBeNull();
  });

  it('frees a slot on release, and a second release does nothing', () => {
    const limiter = createHoldLimiter({ global: 10, perBin: 1 });
    const release = limiter.acquire('a');
    const other = limiter.acquire('b');
    release();
    release();
    expect(limiter.count('a')).toEqual({ total: 1, bin: 0 });
    expect(limiter.acquire('a')).toEqual(expect.any(Function));
    other();
    expect(limiter.count('b')).toEqual({ total: 1, bin: 0 });
  });
});
