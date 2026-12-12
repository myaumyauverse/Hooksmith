import { describe, expect, it } from 'vitest';
import { RESPONSE_PRESETS, applyPreset } from './responsePresets.js';
import { changedFields, toFormValues, validateResponseForm } from '../hooks/useResponseForm.js';

const current = {
  ...toFormValues({ response: { status: 418, body: 'teapot', cors: false, delayMs: 900 } }),
  headers: [{ key: 'X-Old', value: '1' }],
};

describe('response presets', () => {
  it.each(RESPONSE_PRESETS.map((p) => [p.id]))('%s passes the form validation', (id) => {
    expect(validateResponseForm(applyPreset(current, id))).toEqual({});
  });

  it('replaces the reply fields but keeps CORS', () => {
    const v = applyPreset(current, 'stripe-success');
    expect(v).toMatchObject({
      status: '200',
      body: '{"received":true}',
      delayMs: '0',
      cors: false,
    });
    expect(v.headers).toEqual([]);
  });

  it('fills 429 with a Retry-After header', () => {
    const v = applyPreset(current, 'rate-limited');
    expect(v.status).toBe('429');
    expect(v.headers).toEqual([{ key: 'Retry-After', value: '30' }]);
  });

  it('fills chaos for 500 flaky and the delay for slow 5s', () => {
    expect(applyPreset(current, 'flaky-500')).toMatchObject({
      failRatePct: '50',
      failStatus: '500',
    });
    expect(applyPreset(current, 'slow-5s')).toMatchObject({ delayMs: '5000', status: '200' });
  });

  it('204 empty turns into a patch with an empty body', () => {
    const bin = { response: { status: 200, body: '{"ok":true}' } };
    const patch = changedFields(applyPreset(toFormValues(bin), 'no-content'), bin);
    expect(patch).toEqual({ response: { status: 204, body: '' } });
  });

  it('does not share the header array between applications', () => {
    const a = applyPreset(current, 'rate-limited');
    a.headers.push({ key: 'x', value: 'y' });
    expect(applyPreset(current, 'rate-limited').headers).toHaveLength(1);
  });

  it('ignores an unknown preset', () => {
    expect(applyPreset(current, 'nope')).toBe(current);
  });
});
