import { describe, expect, it } from 'vitest';
import { toSignaturePatch, toSignatureValues, validateSignatureForm } from './useSignatureForm.js';

const values = (overrides = {}) => ({ ...toSignatureValues({}), ...overrides });

describe('signature form helpers', () => {
  it('starts from the bin settings with an empty secret (it is never sent back)', () => {
    const v = toSignatureValues({
      signature: { enabled: true, scheme: 'stripe', hasSecret: true, header: '', algo: 'sha1' },
    });
    expect(v).toMatchObject({ enabled: true, scheme: 'stripe', algo: 'sha1', secret: '' });
  });

  it('validates the header, prefix and secret length', () => {
    expect(validateSignatureForm(values({ header: 'bad header' })).header).toBeTruthy();
    expect(validateSignatureForm(values({ scheme: 'generic' })).header).toMatch(/needs the name/);
    expect(validateSignatureForm(values({ prefix: 'a\nb' })).prefix).toBeTruthy();
    expect(validateSignatureForm(values({ secret: 'x'.repeat(257) })).secret).toBeTruthy();
    expect(validateSignatureForm(values({ scheme: 'generic', header: 'X-Sig' }))).toEqual({});
  });

  it('sends the secret only when typed, and an empty one only when clearing', () => {
    expect(toSignaturePatch(values())).not.toHaveProperty('secret');
    expect(toSignaturePatch(values({ secret: 'abc' })).secret).toBe('abc');
    expect(toSignaturePatch(values({ secret: 'abc', clearSecret: true })).secret).toBe('');
  });
});
