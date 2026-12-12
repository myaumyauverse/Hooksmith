import crypto from 'node:crypto';
import { describe, it, expect } from '@jest/globals';
import {
  safeEqual,
  storedBodyBytes,
  verify,
  STRIPE_TOLERANCE_SEC,
} from '../../src/services/signatureService.js';
import { buildSample, DEMO_SIGNING_SECRET } from '../../src/lib/samplePayloads.js';

const SECRET = 'whsec_test_secret';
const BODY = '{"id":"evt_1","amount":999}';
const NOW = new Date('2026-12-12T12:00:00Z');
const NOW_SEC = Math.floor(NOW.getTime() / 1000);

const mac = (algo, data, secret = SECRET) => crypto.createHmac(algo, secret).update(data);
const hex = (data, secret, algo = 'sha256') => mac(algo, data, secret).digest('hex');

const stripeHeader = (t = NOW_SEC, body = BODY, secret = SECRET) =>
  `t=${t},v1=${hex(`${t}.${body}`, secret)}`;

const check = (headers, config, rawBody = BODY) =>
  verify({ rawBody, headers, config: { secret: SECRET, ...config }, now: NOW });

describe('signatureService.verify: GitHub', () => {
  const sig = `sha256=${hex(BODY)}`;

  it('accepts a valid X-Hub-Signature-256', () => {
    expect(check({ 'x-hub-signature-256': sig }, { scheme: 'github' })).toEqual({
      checked: true,
      valid: true,
      reason: null,
      scheme: 'github',
    });
  });

  it('rejects a tampered body', () => {
    const r = check({ 'x-hub-signature-256': sig }, { scheme: 'github' }, BODY.replace('999', '1'));
    expect(r).toMatchObject({ valid: false, reason: 'mismatch' });
  });

  it('rejects the wrong secret', () => {
    const r = verify({
      rawBody: BODY,
      headers: { 'x-hub-signature-256': sig },
      config: { secret: 'other', scheme: 'github' },
    });
    expect(r).toMatchObject({ valid: false, reason: 'mismatch' });
  });

  it('reports a missing header, a missing prefix and non-hex as their own reasons', () => {
    expect(check({}, { scheme: 'github' }).reason).toBe('missing_header');
    expect(check({ 'x-hub-signature-256': hex(BODY) }, { scheme: 'github' }).reason).toBe(
      'malformed_header',
    );
    expect(check({ 'x-hub-signature-256': 'sha256=zz' }, { scheme: 'github' }).reason).toBe(
      'malformed_header',
    );
  });

  it('treats a truncated signature as a mismatch without throwing (length guard)', () => {
    const short = sig.slice(0, -2);
    expect(check({ 'x-hub-signature-256': short }, { scheme: 'github' }).reason).toBe('mismatch');
  });

  it('accepts upper-case hex', () => {
    const upper = `sha256=${hex(BODY).toUpperCase()}`;
    expect(check({ 'x-hub-signature-256': upper }, { scheme: 'github' }).valid).toBe(true);
  });
});

describe('signatureService.verify: Stripe', () => {
  it('accepts a valid Stripe-Signature within the tolerance', () => {
    const r = check({ 'stripe-signature': stripeHeader() }, { scheme: 'stripe' });
    expect(r).toMatchObject({ valid: true, scheme: 'stripe' });
  });

  it('rejects a tampered body and the wrong secret', () => {
    expect(
      check({ 'stripe-signature': stripeHeader() }, { scheme: 'stripe' }, `${BODY} `).reason,
    ).toBe('mismatch');
    const wrong = stripeHeader(NOW_SEC, BODY, 'other');
    expect(check({ 'stripe-signature': wrong }, { scheme: 'stripe' }).reason).toBe('mismatch');
  });

  it('reports a stale timestamp only when the signature itself is right', () => {
    const old = NOW_SEC - STRIPE_TOLERANCE_SEC - 1;
    expect(check({ 'stripe-signature': stripeHeader(old) }, { scheme: 'stripe' }).reason).toBe(
      'stale_timestamp',
    );
    const future = NOW_SEC + STRIPE_TOLERANCE_SEC + 1;
    expect(check({ 'stripe-signature': stripeHeader(future) }, { scheme: 'stripe' }).reason).toBe(
      'stale_timestamp',
    );
    const edge = NOW_SEC - STRIPE_TOLERANCE_SEC;
    expect(check({ 'stripe-signature': stripeHeader(edge) }, { scheme: 'stripe' }).valid).toBe(
      true,
    );
  });

  it('signs the timestamp too: changing t breaks the signature', () => {
    const header = stripeHeader().replace(`t=${NOW_SEC}`, `t=${NOW_SEC + 1}`);
    expect(check({ 'stripe-signature': header }, { scheme: 'stripe' }).reason).toBe('mismatch');
  });

  it('accepts when any of several v1 signatures matches (secret rotation)', () => {
    const good = hex(`${NOW_SEC}.${BODY}`);
    const header = `t=${NOW_SEC},v1=${'ab'.repeat(32)},v1=${good},v0=deadbeef`;
    expect(check({ 'stripe-signature': header }, { scheme: 'stripe' }).valid).toBe(true);
  });

  it.each([
    ['no timestamp', `v1=${'ab'.repeat(32)}`],
    ['a non-numeric timestamp', `t=abc,v1=${'ab'.repeat(32)}`],
    ['no v1', `t=${NOW_SEC},v0=abcd`],
    ['garbage', ',,,=,=='],
    ['an empty value', ''],
  ])('reports malformed_header for %s', (_label, header) => {
    expect(check({ 'stripe-signature': header }, { scheme: 'stripe' }).reason).toBe(
      'malformed_header',
    );
  });
});

describe('signatureService.verify: generic HMAC', () => {
  it.each([
    ['sha1', 'hex'],
    ['sha256', 'hex'],
    ['sha512', 'hex'],
    ['sha256', 'base64'],
  ])('accepts %s/%s with a prefix', (algo, encoding) => {
    const digest = mac(algo, BODY).digest(encoding);
    const r = check(
      { 'x-signature': `v1:${digest}` },
      { scheme: 'generic', header: 'X-Signature', algo, encoding, prefix: 'v1:' },
    );
    expect(r).toMatchObject({ valid: true, scheme: 'generic' });
  });

  it('rejects a digest made with a different algorithm', () => {
    const r = check(
      { 'x-signature': mac('sha1', BODY).digest('hex') },
      { scheme: 'generic', header: 'x-signature', algo: 'sha256', encoding: 'hex' },
    );
    expect(r.reason).toBe('mismatch');
  });

  it('reports missing_header when no header is configured and none is recognised', () => {
    expect(check({ 'x-other': 'abc' }, { scheme: 'generic' }).reason).toBe('missing_header');
  });

  it('rejects invalid base64', () => {
    const r = check(
      { 'x-signature': 'not base64!' },
      { scheme: 'generic', header: 'x-signature', encoding: 'base64' },
    );
    expect(r.reason).toBe('malformed_header');
  });

  it('uses the first value of a repeated header', () => {
    const r = check(
      { 'x-signature': [hex(BODY), 'junk'] },
      { scheme: 'generic', header: 'x-signature' },
    );
    expect(r.valid).toBe(true);
  });
});

describe('signatureService.verify: auto and edge cases', () => {
  it.each(['stripe', 'github', 'razorpay'])(
    'auto-detects and accepts the %s test-webhook sample',
    (preset) => {
      const sample = buildSample(preset, NOW);
      const r = verify({
        rawBody: Buffer.from(sample.body),
        headers: sample.headers,
        config: { secret: DEMO_SIGNING_SECRET, scheme: 'auto' },
        now: NOW,
      });
      expect(r.valid).toBe(true);
    },
  );

  it('reports no_secret without looking further', () => {
    const r = verify({ rawBody: BODY, headers: {}, config: { scheme: 'github' } });
    expect(r).toEqual({ checked: true, valid: false, reason: 'no_secret', scheme: 'github' });
  });

  it('checks exact bytes: a Buffer body with invalid UTF-8 verifies', () => {
    const bytes = Buffer.from([0x7b, 0xff, 0xfe, 0x7d]);
    const sig = `sha256=${crypto.createHmac('sha256', SECRET).update(bytes).digest('hex')}`;
    const r = verify({
      rawBody: bytes,
      headers: { 'x-hub-signature-256': sig },
      config: { secret: SECRET, scheme: 'github' },
    });
    expect(r.valid).toBe(true);
  });

  it('never throws on odd input', () => {
    for (const headers of [null, undefined, 'x', { 'stripe-signature': 42 }]) {
      expect(() => verify({ rawBody: undefined, headers, config: { secret: 's' } })).not.toThrow();
    }
    expect(() => verify({})).not.toThrow();
  });
});

describe('safeEqual and storedBodyBytes', () => {
  it('compares buffers by content and treats different lengths as unequal', () => {
    expect(safeEqual(Buffer.from('abc'), Buffer.from('abc'))).toBe(true);
    expect(safeEqual(Buffer.from('abc'), Buffer.from('abd'))).toBe(false);
    expect(safeEqual(Buffer.from('abc'), Buffer.from('abcd'))).toBe(false);
    expect(safeEqual('abc', Buffer.from('abc'))).toBe(false);
  });

  it('decodes a binary stored body from base64 and text as UTF-8', () => {
    const bytes = Buffer.from([0, 255, 1]);
    expect(storedBodyBytes({ rawBody: bytes.toString('base64'), isBinary: true })).toEqual(bytes);
    expect(storedBodyBytes({ rawBody: 'héllo', isBinary: false })).toEqual(Buffer.from('héllo'));
  });
});
