import { describe, it, expect, jest } from '@jest/globals';
import { checkTarget, isPrivateAddress, MAX_URL_LENGTH } from '../../src/lib/ssrfGuard.js';

const resolvesTo =
  (...addresses) =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'fe80::1%eth0',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:ac10:1',
    '::ffff:c0a8:101',
    '::ffff:169.254.169.254',
    '::127.0.0.1',
    '::7f00:1',
    '::c0a8:101',
    '64:ff9b::7f00:1',
    '64:ff9b::ac10:1',
    '64:ff9b::a9fe:a9fe',
    '::ffff:127.0.0.1%eth0',
    'fe80::1%lo',
    'not-an-ip',
  ])('blocks %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '93.184.216.34',
    '172.15.255.255',
    '172.32.0.1',
    '100.128.0.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
  ])('allows %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('checkTarget', () => {
  it.each([
    ['file:///etc/passwd'],
    ['ftp://example.com/'],
    ['gopher://example.com/'],
    ['javascript:alert(1)'],
  ])('blocks non-http scheme %s even when private targets are allowed', async (url) => {
    const res = await checkTarget(url, { allowPrivate: true });
    expect(res).toMatchObject({ ok: false, code: 'BLOCKED_TARGET' });
  });

  it('blocks URLs with credentials', async () => {
    const res = await checkTarget('http://user:pass@example.com/', { allowPrivate: true });
    expect(res).toMatchObject({ ok: false, code: 'BLOCKED_TARGET' });
  });

  it.each([['not a url'], [''], [null], ['http://x/' + 'a'.repeat(MAX_URL_LENGTH)]])(
    'rejects invalid URL %#',
    async (url) => {
      expect(await checkTarget(url)).toMatchObject({ ok: false, code: 'INVALID_URL' });
    },
  );

  it.each([
    ['http://127.0.0.1:3000/'],
    ['http://169.254.169.254/latest/meta-data/'],
    ['http://[::1]/'],
    ['http://[::ffff:127.0.0.1]/'],
    ['http://2130706433/'], // decimal 127.0.0.1
    ['http://0x7f.1/'], // hex shorthand
    ['http://0177.0.0.1/'], // octal
    ['http://0/'],
  ])('blocks private IP literal %s without a DNS lookup', async (url) => {
    const lookup = jest.fn();
    const res = await checkTarget(url, { lookup });
    expect(res).toMatchObject({ ok: false, code: 'BLOCKED_TARGET' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('blocks a hostname that resolves to a private address', async () => {
    const res = await checkTarget('http://internal.example/', { lookup: resolvesTo('10.0.0.5') });
    expect(res).toMatchObject({ ok: false, code: 'BLOCKED_TARGET' });
    expect(res.message).toContain('10.0.0.5');
  });

  it('blocks when any one of several records is private', async () => {
    const res = await checkTarget('https://mixed.example/', {
      lookup: resolvesTo('93.184.216.34', '127.0.0.1'),
    });
    expect(res).toMatchObject({ ok: false, code: 'BLOCKED_TARGET' });
  });

  it('allows a hostname that resolves only to public addresses and returns them for pinning', async () => {
    const res = await checkTarget('https://api.example/hook?x=1', {
      lookup: resolvesTo('93.184.216.34', '2606:4700:4700::1111'),
    });
    expect(res.ok).toBe(true);
    expect(res.url.href).toBe('https://api.example/hook?x=1');
    expect(res.addresses).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);
  });

  it('asks DNS for every address', async () => {
    const lookup = jest.fn(resolvesTo('8.8.8.8'));
    await checkTarget('http://api.example/', { lookup });
    expect(lookup).toHaveBeenCalledWith('api.example', { all: true, verbatim: true });
  });

  it('returns ENOTFOUND when DNS fails or returns nothing', async () => {
    const failing = async () => {
      throw Object.assign(new Error('nope'), { code: 'ENOTFOUND' });
    };
    expect(await checkTarget('http://nope.example/', { lookup: failing })).toMatchObject({
      ok: false,
      code: 'ENOTFOUND',
    });
    expect(await checkTarget('http://empty.example/', { lookup: resolvesTo() })).toMatchObject({
      ok: false,
      code: 'ENOTFOUND',
    });
  });

  it('skips the IP checks and DNS when private targets are allowed', async () => {
    const lookup = jest.fn();
    const res = await checkTarget('http://localhost:3000/webhooks', { allowPrivate: true, lookup });
    expect(res.ok).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('accepts a URL object', async () => {
    const res = await checkTarget(new URL('http://8.8.8.8/'));
    expect(res.ok).toBe(true);
  });
});
