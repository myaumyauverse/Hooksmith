import { describe, it, expect, jest } from '@jest/globals';
import { decide, NO_CHAOS } from '../../src/services/chaosService.js';

const never = () => 0.999999;

describe('chaosService.decide', () => {
  it('does nothing with the default settings', () => {
    expect(decide({ hitNumber: 1 })).toEqual(NO_CHAOS);
  });

  it('fails the first N hits with the fail status', () => {
    const chaos = { failFirstN: 2, failStatus: 502 };
    expect(decide({ hitNumber: 1, chaos, rng: never })).toEqual({
      fail: true,
      status: 502,
      reason: 'failFirstN',
      drop: false,
    });
    expect(decide({ hitNumber: 2, chaos, rng: never }).reason).toBe('failFirstN');
    expect(decide({ hitNumber: 3, chaos, rng: never })).toEqual(NO_CHAOS);
  });

  it('fails by rate using the injected random source', () => {
    const chaos = { failRatePct: 30 };
    expect(decide({ hitNumber: 1, chaos, rng: () => 0.29 })).toMatchObject({
      reason: 'failRate',
      status: 503,
    });
    expect(decide({ hitNumber: 1, chaos, rng: () => 0.3 })).toEqual(NO_CHAOS);
  });

  it('turns a failure into a drop when dropConnection is on', () => {
    const chaos = { failFirstN: 1, dropConnection: true, failStatus: 500 };
    expect(decide({ hitNumber: 1, chaos, rng: never })).toEqual({
      fail: true,
      status: null,
      reason: 'drop',
      drop: true,
    });
    expect(decide({ hitNumber: 2, chaos, rng: never })).toEqual(NO_CHAOS);
  });
});

describe('chaosService.decide matrix', () => {
  // [failFirstN, failRatePct, hitNumber, rng value, expected reason]
  it.each([
    [0, 0, 1, 0, null],
    [0, 0, 99, 0, null],
    [2, 0, 1, 0.99, 'failFirstN'],
    [2, 0, 2, 0.99, 'failFirstN'],
    [2, 0, 3, 0, null],
    [0, 100, 1, 0.999999, 'failRate'],
    [0, 100, 50, 0, 'failRate'],
    [0, 50, 1, 0.4999, 'failRate'],
    [0, 50, 1, 0.5, null],
    [2, 100, 1, 0, 'failFirstN'],
    [2, 100, 3, 0, 'failRate'],
    [2, 0, 0, 0, null],
    [50, 0, 50, 0.9, 'failFirstN'],
    [50, 0, 51, 0.9, null],
  ])('firstN=%p rate=%p hit=%p rng=%p -> %p', (failFirstN, failRatePct, hitNumber, r, reason) => {
    const result = decide({ hitNumber, chaos: { failFirstN, failRatePct }, rng: () => r });
    expect(result.reason).toBe(reason);
    expect(result.fail).toBe(reason !== null);
    expect(result.status).toBe(reason ? 503 : null);
  });

  it('never calls rng while a fail-first-N slot applies, or when the rate is 0', () => {
    const rng = jest.fn(() => 0);
    decide({ hitNumber: 1, chaos: { failFirstN: 1, failRatePct: 50 }, rng });
    decide({ hitNumber: 5, chaos: { failFirstN: 0, failRatePct: 0 }, rng });
    expect(rng).not.toHaveBeenCalled();
  });

  it('ignores dropConnection when nothing fails', () => {
    expect(decide({ hitNumber: 1, chaos: { dropConnection: true }, rng: () => 0 })).toEqual(
      NO_CHAOS,
    );
  });

  it('drops rate failures too', () => {
    const chaos = { failRatePct: 100, dropConnection: true };
    expect(decide({ hitNumber: 7, chaos, rng: () => 0 })).toMatchObject({
      reason: 'drop',
      drop: true,
    });
  });
});
