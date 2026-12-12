import { beforeEach, describe, expect, it } from 'vitest';
import {
  FORWARD_KEY,
  buildForwardInit,
  describeForwardError,
  forwardableHeaders,
  loadForward,
  saveForward,
  validateTarget,
} from './browserForward.js';

describe('forwardableHeaders', () => {
  it('drops browser-controlled, hop-by-hop and proxy headers and keeps the rest', () => {
    expect(
      forwardableHeaders({
        Host: 'api.test',
        'content-length': '12',
        cookie: 'a=b',
        connection: 'keep-alive',
        'x-forwarded-for': '1.2.3.4',
        'sec-fetch-mode': 'cors',
        'cf-ray': 'x',
        'user-agent': 'Stripe/1.0',
        'content-type': 'application/json',
        'stripe-signature': 't=1,v1=abc',
        'x-multi': ['a', 'b'],
        'x-null': null,
      }),
    ).toEqual({
      'content-type': 'application/json',
      'stripe-signature': 't=1,v1=abc',
      'x-multi': 'a, b',
    });
  });
});

describe('buildForwardInit', () => {
  it('sends text bodies as stored', () => {
    expect(
      buildForwardInit({
        method: 'post',
        headers: { 'content-type': 'text/plain' },
        rawBody: 'hi',
      }),
    ).toEqual({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'hi' });
  });

  it('decodes base64 for binary bodies', () => {
    const init = buildForwardInit({ method: 'PUT', headers: {}, rawBody: 'AAH/', isBinary: true });
    expect([...init.body]).toEqual([0, 1, 255]);
  });

  it('never sends a body with GET or HEAD, or an empty one', () => {
    expect(buildForwardInit({ method: 'GET', rawBody: 'x' })).not.toHaveProperty('body');
    expect(buildForwardInit({ method: 'HEAD', rawBody: 'x' })).not.toHaveProperty('body');
    expect(buildForwardInit({ method: 'POST', rawBody: '' })).not.toHaveProperty('body');
  });
});

describe('validateTarget', () => {
  const hook = 'https://api.test/hook/abc';
  it('accepts http and https, including localhost', () => {
    expect(validateTarget('http://localhost:3000/webhook', hook)).toBeNull();
    expect(validateTarget(' https://example.com/x ', hook)).toBeNull();
  });
  it('refuses bad URLs, other schemes and credentials in the URL', () => {
    expect(validateTarget('localhost:3000', hook)).toMatch(/full URL|http/);
    expect(validateTarget('not a url', hook)).toMatch(/full URL/);
    expect(validateTarget('ftp://x.test/', hook)).toMatch(/http/);
    expect(validateTarget('javascript:alert(1)', hook)).toMatch(/http/);
    expect(validateTarget('https://u:p@x.test/', hook)).toMatch(/credentials/);
  });
  it('refuses any Hooksmith hook URL, so forwarding cannot loop', () => {
    expect(validateTarget(hook, hook)).toMatch(/loop/);
    expect(validateTarget('https://api.test/hook/other-bin?x=1', hook)).toMatch(/loop/);
    expect(validateTarget('https://api.test/api/health', hook)).toBeNull();
  });
});

describe('settings storage', () => {
  beforeEach(() => localStorage.clear());
  it('round-trips per bin and defaults to off', () => {
    expect(loadForward('a')).toEqual({ enabled: false, url: '' });
    saveForward('a', { enabled: true, url: 'http://localhost:3000' });
    saveForward('b', { enabled: false, url: 'http://x.test' });
    expect(loadForward('a')).toEqual({ enabled: true, url: 'http://localhost:3000' });
    expect(loadForward('b')).toEqual({ enabled: false, url: 'http://x.test' });
  });
  it('survives junk in storage and ignores inherited keys', () => {
    localStorage.setItem(FORWARD_KEY, '{nope');
    expect(loadForward('a')).toEqual({ enabled: false, url: '' });
    localStorage.setItem(FORWARD_KEY, JSON.stringify({ a: { enabled: 'yes', url: 5 } }));
    expect(loadForward('a')).toEqual({ enabled: false, url: '' });
    expect(loadForward('__proto__')).toEqual({ enabled: false, url: '' });
  });
});

describe('describeForwardError', () => {
  it('names timeouts and treats everything else as blocked or unreachable', () => {
    expect(describeForwardError({ name: 'TimeoutError' })).toMatch(/15s/);
    expect(describeForwardError(new TypeError('Failed to fetch'))).toMatch(/CORS/);
  });
});
