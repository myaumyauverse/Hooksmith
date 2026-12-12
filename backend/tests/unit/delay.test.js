import { describe, it, expect, jest } from '@jest/globals';
import { computeDelay, MAX_DELAY_MS, sleep } from '../../src/lib/delay.js';

describe('computeDelay', () => {
  it('returns 0 without a delay, whatever the jitter', () => {
    expect(computeDelay({})).toBe(0);
    expect(computeDelay({ delayMs: 0, jitterPct: 50, rng: () => 0.99 })).toBe(0);
  });

  it('returns the delay unchanged without jitter', () => {
    expect(computeDelay({ delayMs: 1000, jitterPct: 0, rng: () => 0.9 })).toBe(1000);
  });

  it('spreads the delay by ±jitterPct', () => {
    expect(computeDelay({ delayMs: 1000, jitterPct: 20, rng: () => 0 })).toBe(800);
    expect(computeDelay({ delayMs: 1000, jitterPct: 20, rng: () => 0.5 })).toBe(1000);
    expect(computeDelay({ delayMs: 1000, jitterPct: 20, rng: () => 0.999999 })).toBe(1200);
  });

  it('clamps to the maximum and caps jitter at 50%', () => {
    expect(computeDelay({ delayMs: MAX_DELAY_MS, jitterPct: 50, rng: () => 0.999 })).toBe(
      MAX_DELAY_MS,
    );
    expect(computeDelay({ delayMs: 1000, jitterPct: 90, rng: () => 0 })).toBe(500);
  });

  it('treats garbage as no delay', () => {
    expect(computeDelay({ delayMs: NaN })).toBe(0);
    expect(computeDelay({ delayMs: -5 })).toBe(0);
  });
});

describe('sleep', () => {
  it('resolves true after the time passes', async () => {
    jest.useFakeTimers();
    try {
      const done = sleep(1000);
      jest.advanceTimersByTime(1000);
      await expect(done).resolves.toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('resolves false and clears its timer when aborted', async () => {
    jest.useFakeTimers();
    try {
      const controller = new AbortController();
      const done = sleep(10_000, controller.signal);
      expect(jest.getTimerCount()).toBe(1);
      controller.abort();
      await expect(done).resolves.toBe(false);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('resolves false at once for an already aborted signal', async () => {
    await expect(sleep(10_000, AbortSignal.abort())).resolves.toBe(false);
  });
});
