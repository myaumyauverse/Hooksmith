import { describe, expect, it } from 'vitest';
import {
  changedFields,
  mapServerError,
  RESPONSE_BODY_MAX,
  toFormValues,
  validateResponseForm,
} from './useResponseForm.js';

const valid = { status: '200', contentType: 'application/json', body: '{}' };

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
  const saved = { status: 200, contentType: 'application/json', body: '{"ok":true}' };

  it('returns only what changed, with status as a number', () => {
    expect(changedFields({ ...toFormValues(saved), status: '500' }, saved)).toEqual({
      status: 500,
    });
  });

  it('returns nothing when unchanged', () => {
    expect(changedFields(toFormValues(saved), saved)).toEqual({});
  });
});

describe('mapServerError', () => {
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
