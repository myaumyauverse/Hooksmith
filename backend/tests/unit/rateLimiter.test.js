import { describe, it, expect } from '@jest/globals';
import { createRateLimiter, normalizeIp } from '../../src/lib/rateLimiter.js';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

describe('createRateLimiter', () => {
  it('allows up to the limit, then refuses with a Retry-After in whole seconds', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000, now: c.now });
    expect(rl.hit('a')).toEqual({ allowed: true, remaining: 2, retryAfterSec: 0 });
    rl.hit('a');
    expect(rl.hit('a').remaining).toBe(0);
    c.advance(10_500);
    expect(rl.hit('a')).toEqual({ allowed: false, remaining: 0, retryAfterSec: 50 });
  });

  it('counts keys separately', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1000, now: clock().now });
    expect(rl.hit('a').allowed).toBe(true);
    expect(rl.hit('b').allowed).toBe(true);
    expect(rl.hit('a').allowed).toBe(false);
  });

  it('starts a fresh window once the old one ends (exactly at resetAt)', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 1, windowMs: 1000, now: c.now });
    rl.hit('a');
    expect(rl.hit('a').allowed).toBe(false);
    c.advance(1000);
    expect(rl.hit('a').allowed).toBe(true);
  });

  it('never reports a Retry-After below 1 second', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 1, windowMs: 1000, now: c.now });
    rl.hit('a');
    c.advance(999);
    expect(rl.hit('a').retryAfterSec).toBe(1);
  });

  it('limit 0 turns the limiter off and tracks nothing', () => {
    const rl = createRateLimiter({ limit: 0, windowMs: 1000 });
    for (let i = 0; i < 100; i += 1) expect(rl.hit('a').allowed).toBe(true);
    expect(rl.size()).toBe(0);
  });

  it('sweeps ended windows when a new key arrives', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 5, windowMs: 1000, now: c.now });
    rl.hit('a');
    rl.hit('b');
    c.advance(1000);
    rl.hit('c');
    expect(rl.size()).toBe(1);
  });

  it('caps tracked keys by forgetting the oldest window', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2, now: clock().now });
    rl.hit('a');
    rl.hit('b');
    rl.hit('c');
    expect(rl.size()).toBe(2);
    // "a" was forgotten, so it gets a fresh window; "c" is still limited.
    expect(rl.hit('a').allowed).toBe(true);
    expect(rl.hit('c').allowed).toBe(false);
  });

  it('reset() forgets every window', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, now: clock().now });
    rl.hit('a');
    rl.reset();
    expect(rl.hit('a').allowed).toBe(true);
  });
});

describe('normalizeIp', () => {
  it('unwraps IPv4-mapped IPv6 and lowercases IPv6', () => {
    expect(normalizeIp('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(normalizeIp('::FFFF:10.0.0.1')).toBe('10.0.0.1');
    expect(normalizeIp('2001:DB8::1')).toBe('2001:db8::1');
    expect(normalizeIp(' 1.2.3.4 ')).toBe('1.2.3.4');
  });

  it('copes with missing values', () => {
    expect(normalizeIp(undefined)).toBe('');
    expect(normalizeIp(null)).toBe('');
  });
});
