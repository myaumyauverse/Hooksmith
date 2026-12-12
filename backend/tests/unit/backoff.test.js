import { computeBackoffMs, nextRetryAt } from '../../src/lib/backoff.js';

describe('backoff', () => {
  it('doubles delay per attempt and caps at maxMs', () => {
    const midRng = () => 0.5; // zero jitter
    expect(computeBackoffMs(1, { baseMs: 1000, maxMs: 10_000, rng: midRng })).toBe(1000);
    expect(computeBackoffMs(2, { baseMs: 1000, maxMs: 10_000, rng: midRng })).toBe(2000);
    expect(computeBackoffMs(3, { baseMs: 1000, maxMs: 10_000, rng: midRng })).toBe(4000);
    expect(computeBackoffMs(6, { baseMs: 1000, maxMs: 10_000, rng: midRng })).toBe(10_000);
  });

  it('applies bounded jitter and floors at 100ms', () => {
    expect(computeBackoffMs(1, { baseMs: 1000, jitterPct: 0.25, rng: () => 0 })).toBe(750);
    expect(computeBackoffMs(1, { baseMs: 1000, jitterPct: 0.25, rng: () => 1 })).toBe(1250);
    expect(computeBackoffMs(1, { baseMs: 10, jitterPct: 0.5, rng: () => 0 })).toBe(100);
  });

  it('computes nextRetryAt using injected clock', () => {
    const fixed = 1_700_000_000_000;
    const dt = nextRetryAt(2, { now: () => fixed, baseMs: 1000, rng: () => 0.5 });
    expect(dt.getTime()).toBe(fixed + 2000);
  });
});
