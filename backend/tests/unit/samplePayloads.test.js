import crypto from 'node:crypto';
import { describe, it, expect } from '@jest/globals';
import { DEMO_SIGNING_SECRET, PRESET_NAMES, buildSample } from '../../src/lib/samplePayloads.js';

const hmacHex = (data) =>
  crypto.createHmac('sha256', DEMO_SIGNING_SECRET).update(data).digest('hex');

describe('buildSample', () => {
  it('offers stripe, github and razorpay', () => {
    expect(PRESET_NAMES).toEqual(['stripe', 'github', 'razorpay']);
  });

  it.each(PRESET_NAMES)('%s builds a POST with a JSON body and lowercase headers', (name) => {
    const s = buildSample(name);
    expect(s.method).toBe('POST');
    expect(s.path.startsWith('/')).toBe(true);
    expect(() => JSON.parse(s.body)).not.toThrow();
    expect(s.headers['content-type']).toBe('application/json');
    expect(s.headers['content-length']).toBe(String(Buffer.byteLength(s.body)));
    expect(s.headers['x-hooksmith-test']).toBe('true');
    for (const key of Object.keys(s.headers)) expect(key).toBe(key.toLowerCase());
  });

  it('gives each send a fresh event id', () => {
    const a = JSON.parse(buildSample('stripe').body).id;
    const b = JSON.parse(buildSample('stripe').body).id;
    expect(a).not.toBe(b);
  });

  it('signs stripe as t=<ts>,v1=hmac(t.body)', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const s = buildSample('stripe', now);
    const t = Math.floor(now.getTime() / 1000);
    expect(s.headers['stripe-signature']).toBe(`t=${t},v1=${hmacHex(`${t}.${s.body}`)}`);
  });

  it('signs github as sha256=hmac(body)', () => {
    const s = buildSample('github');
    expect(s.headers['x-hub-signature-256']).toBe(`sha256=${hmacHex(s.body)}`);
    expect(s.headers['x-github-event']).toBe('push');
  });

  it('signs razorpay as hmac(body)', () => {
    const s = buildSample('razorpay');
    expect(s.headers['x-razorpay-signature']).toBe(hmacHex(s.body));
  });

  it('throws on an unknown preset', () => {
    expect(() => buildSample('paypal')).toThrow(/Unknown preset/);
  });
});
