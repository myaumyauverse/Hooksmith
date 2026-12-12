import { describe, it, expect } from '@jest/globals';
import { buildResponse, DEFAULT_RESPONSE } from '../../src/services/responseService.js';

describe('buildResponse', () => {
  it('returns the defaults for a bin with no response config', () => {
    expect(buildResponse({})).toEqual(DEFAULT_RESPONSE);
    expect(buildResponse(undefined)).toEqual(DEFAULT_RESPONSE);
  });

  it('uses the configured status, content type and body', () => {
    const bin = { response: { status: 500, contentType: 'text/plain', body: 'boom' } };
    expect(buildResponse(bin)).toEqual({ status: 500, contentType: 'text/plain', body: 'boom' });
  });

  it('keeps an intentionally empty body', () => {
    expect(buildResponse({ response: { body: '' } }).body).toBe('');
  });

  it.each([[199], [600], [204.5], ['500'], [null]])('falls back to 200 for status %p', (status) => {
    expect(buildResponse({ response: { status } }).status).toBe(200);
  });

  it.each([[''], ['text/plain\r\nSet-Cookie: x=1'], [42]])(
    'falls back to application/json for content type %p',
    (contentType) => {
      expect(buildResponse({ response: { contentType } }).contentType).toBe('application/json');
    },
  );
});
