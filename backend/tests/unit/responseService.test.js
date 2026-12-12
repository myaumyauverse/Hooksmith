import { describe, it, expect } from '@jest/globals';
import {
  buildPreflightHeaders,
  buildResponse,
  DEFAULT_RESPONSE,
  isPreflight,
} from '../../src/services/responseService.js';

describe('buildResponse', () => {
  it('returns the defaults for a bin with no response config', () => {
    expect(buildResponse({})).toMatchObject(DEFAULT_RESPONSE);
    expect(buildResponse(undefined)).toMatchObject(DEFAULT_RESPONSE);
  });

  it('uses the configured status, content type and body', () => {
    const bin = { response: { status: 500, contentType: 'text/plain', body: 'boom' } };
    expect(buildResponse(bin)).toMatchObject({
      status: 500,
      contentType: 'text/plain',
      body: 'boom',
    });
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

const SANDBOX = { 'Content-Security-Policy': 'sandbox' };

describe('buildResponse headers', () => {
  it('adds CORS headers unless cors is off', () => {
    expect(buildResponse({}).headers['Access-Control-Allow-Origin']).toBe('*');
    expect(buildResponse({ response: { cors: false } }).headers).toEqual(SANDBOX);
  });

  it('adds custom headers, which may override the CORS defaults', () => {
    const headers = [
      { key: 'X-Trace', value: 'abc' },
      { key: 'Access-Control-Allow-Origin', value: 'https://app.example' },
    ];
    expect(buildResponse({ response: { headers } }).headers).toEqual({
      'Access-Control-Allow-Origin': 'https://app.example',
      'Access-Control-Expose-Headers': '*',
      'X-Trace': 'abc',
      ...SANDBOX,
    });
  });

  it('skips unsafe or reserved stored headers instead of failing', () => {
    const headers = [
      { key: 'X-Evil', value: 'a\r\nSet-Cookie: s=1' },
      { key: 'Bad Name', value: 'x' },
      { key: 'Content-Length', value: '1' },
      { key: 'Transfer-Encoding', value: 'chunked' },
      { key: 'Content-Type', value: 'text/html' },
      { key: 'Content-Security-Policy', value: 'default-src *' },
      { key: 'X-Ok', value: 'fine' },
    ];
    expect(buildResponse({ response: { cors: false, headers } }).headers).toEqual({
      'X-Ok': 'fine',
      ...SANDBOX,
    });
  });

  it('ignores a headers value that is not a list', () => {
    expect(buildResponse({ response: { cors: false, headers: 'nope' } }).headers).toEqual(SANDBOX);
  });
});

describe('preflight', () => {
  const preflightHeaders = { origin: 'https://a.example', 'access-control-request-method': 'POST' };

  it('detects a CORS preflight only with Origin and Access-Control-Request-Method', () => {
    expect(isPreflight({}, 'OPTIONS', preflightHeaders)).toBe(true);
    expect(isPreflight({}, 'OPTIONS', { origin: 'https://a.example' })).toBe(false);
    expect(isPreflight({}, 'OPTIONS', {})).toBe(false);
    expect(isPreflight({}, 'POST', preflightHeaders)).toBe(false);
    expect(isPreflight({ response: { cors: false } }, 'OPTIONS', preflightHeaders)).toBe(false);
  });

  it('echoes well-formed requested headers only', () => {
    expect(
      buildPreflightHeaders({ 'access-control-request-headers': 'content-type, x-signature' })[
        'Access-Control-Allow-Headers'
      ],
    ).toBe('content-type, x-signature');
    expect(
      buildPreflightHeaders({ 'access-control-request-headers': 'x\r\nSet-Cookie: a' }),
    ).not.toHaveProperty('Access-Control-Allow-Headers');
  });
});
