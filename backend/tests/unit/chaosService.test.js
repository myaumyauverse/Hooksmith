import { describe, it, expect } from '@jest/globals';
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
