import { describe, expect, it } from 'vitest';
import {
  changedFields,
  mapServerError,
  RESPONSE_BODY_MAX,
  toFormValues,
  validateResponseForm,
} from './useResponseForm.js';

const valid = { ...toFormValues({}), body: '{}' };

describe('validateResponseForm', () => {
  it('accepts valid values', () => {
    expect(validateResponseForm(valid)).toEqual({});
    expect(validateResponseForm({ ...valid, contentType: 'text/plain; charset=utf-8' })).toEqual(
      {},
    );
  });

  it.each(['199', '600', '20a', '', '200.5', '-200'])('rejects status %p', (status) => {
    expect(validateResponseForm({ ...valid, status }).status).toBeTruthy();
  });

  it.each(['', 'json', 'text/plain\nX-Evil: 1', `a/${'b'.repeat(120)}`])(
    'rejects content type %p',
    (contentType) => {
      expect(validateResponseForm({ ...valid, contentType }).contentType).toBeTruthy();
    },
  );

  it('limits the body to 100KB', () => {
    expect(validateResponseForm({ ...valid, body: 'x'.repeat(RESPONSE_BODY_MAX) })).toEqual({});
    expect(validateResponseForm({ ...valid, body: 'x'.repeat(RESPONSE_BODY_MAX + 1) }).body).toBe(
      'Body must be at most 100KB',
    );
  });
});

describe('changedFields', () => {
  const saved = {
    response: {
      status: 200,
      contentType: 'application/json',
      body: '{"ok":true}',
      headers: [{ key: 'X-A', value: '1' }],
      cors: true,
      delayMs: 0,
      jitterPct: 0,
    },
  };

  it('returns only what changed, with numbers as numbers', () => {
    expect(changedFields({ ...toFormValues(saved), status: '500', delayMs: '250' }, saved)).toEqual(
      {
        response: { status: 500, delayMs: 250 },
      },
    );
  });

  it('returns nothing when unchanged', () => {
    expect(changedFields(toFormValues(saved), saved)).toEqual({});
  });

  it('sends the whole header list when it changes, without blank rows', () => {
    const values = {
      ...toFormValues(saved),
      headers: [
        { key: ' X-A ', value: '2' },
        { key: '', value: '' },
      ],
    };
    expect(changedFields(values, saved)).toEqual({
      response: { headers: [{ key: 'X-A', value: '2' }] },
    });
  });
});

describe('validateResponseForm headers and delay', () => {
  const withHeader = (key, value) => ({ ...valid, headers: [{ key, value }] });

  it.each([
    ['Bad Name', 'x', 'headers.0.key'],
    ['Transfer-Encoding', 'chunked', 'headers.0.key'],
    ['', 'orphan value', 'headers.0.key'],
    ['X-A', 'a\nb', 'headers.0.value'],
  ])('flags header %p: %p', (key, value, field) => {
    expect(validateResponseForm(withHeader(key, value))).toHaveProperty([field]);
  });

  it('ignores an empty header row', () => {
    expect(validateResponseForm(withHeader('', ''))).toEqual({});
  });

  it.each([
    ['delayMs', '30001'],
    ['delayMs', '-1'],
    ['jitterPct', '51'],
    ['jitterPct', '1.5'],
  ])('rejects %s = %p', (field, value) => {
    expect(validateResponseForm({ ...valid, [field]: value })).toHaveProperty([field]);
  });
});

describe('mapServerError', () => {
  it('maps nested header paths onto the row fields', () => {
    const err = { status: 400, details: [{ path: 'response.headers.0.value', message: 'bad' }] };
    expect(mapServerError(err).fieldErrors).toEqual({ 'headers.0.value': 'bad' });
  });

  it('maps detail paths onto fields', () => {
    const err = { status: 400, details: [{ path: 'response.status', message: 'too big' }] };
    expect(mapServerError(err)).toEqual({ fieldErrors: { status: 'too big' }, formError: null });
  });

  it('explains a missing or wrong manage token', () => {
    expect(mapServerError({ status: 403 }).formError).toMatch(/manage token/);
    expect(mapServerError({ status: 401 }).formError).toMatch(/manage token/);
  });

  it('falls back to the error message', () => {
    expect(mapServerError({ status: 0, message: 'Could not reach the Hooksmith server' })).toEqual({
      fieldErrors: {},
      formError: 'Could not reach the Hooksmith server',
    });
  });
});

describe('chaos fields', () => {
  it('reads chaos settings from the bin with defaults', () => {
    expect(toFormValues({})).toMatchObject({
      failFirstN: '0',
      failRatePct: '0',
      failStatus: '503',
      dropConnection: false,
    });
  });

  it('puts chaos changes in the chaos group', () => {
    const bin = {
      chaos: { failFirstN: 0, failRatePct: 0, failStatus: 503, dropConnection: false },
    };
    const values = { ...toFormValues(bin), failRatePct: '25', dropConnection: true };
    expect(changedFields(values, bin)).toEqual({
      chaos: { failRatePct: 25, dropConnection: true },
    });
  });

  it.each([
    ['failFirstN', '51'],
    ['failRatePct', '101'],
    ['failStatus', '399'],
    ['failStatus', '600'],
  ])('rejects %s = %p', (field, value) => {
    expect(validateResponseForm({ ...valid, [field]: value })).toHaveProperty([field]);
  });

  it('maps chaos server errors onto fields', () => {
    const err = { status: 400, details: [{ path: 'chaos.failStatus', message: 'too small' }] };
    expect(mapServerError(err).fieldErrors).toEqual({ failStatus: 'too small' });
  });
});
