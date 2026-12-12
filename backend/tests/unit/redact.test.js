import { describe, it, expect } from '@jest/globals';
import {
  REDACTED,
  isValidPath,
  redactHeaders,
  redactPaths,
  redactRecord,
} from '../../src/lib/redact.js';

describe('isValidPath', () => {
  it.each(['card.number', 'items.0.token', 'items.*.token', 'a', 'x-y_z.1'])('accepts %s', (p) =>
    expect(isValidPath(p)).toBe(true),
  );
  it.each([
    '',
    '.a',
    'a.',
    'a..b',
    'a.__proto__',
    'constructor',
    'a.prototype.b',
    'a[0]',
    'a b',
    'x'.repeat(201),
  ])('refuses %j', (p) => expect(isValidPath(p)).toBe(false));
});

describe('redactHeaders', () => {
  it('masks listed headers (repeated values too) and leaves others', () => {
    const { headers, changed } = redactHeaders(
      { authorization: 'Bearer x', cookie: ['a=1', 'b=2'], accept: '*/*' },
      ['Authorization', 'cookie'],
    );
    expect(headers).toEqual({
      authorization: REDACTED,
      cookie: [REDACTED, REDACTED],
      accept: '*/*',
    });
    expect(changed).toBe(true);
    expect(redactHeaders({ a: '1' }, ['b']).changed).toBe(false);
  });
});

describe('redactPaths', () => {
  const body = {
    card: { number: '4242', exp: '12/30' },
    items: [{ token: 't1', id: 1 }, { token: 't2', id: 2 }, 'plain'],
  };

  it('masks exact and wildcard paths without touching the input', () => {
    const before = JSON.stringify(body);
    const { value, changed } = redactPaths(body, ['card.number', 'items.*.token']);
    expect(changed).toBe(true);
    expect(value).toEqual({
      card: { number: REDACTED, exp: '12/30' },
      items: [{ token: REDACTED, id: 1 }, { token: REDACTED, id: 2 }, 'plain'],
    });
    expect(JSON.stringify(body)).toBe(before);
  });

  it('masks a whole subtree and array indexes', () => {
    expect(redactPaths(body, ['card']).value.card).toBe(REDACTED);
    expect(redactPaths(body, ['items.1']).value.items[1]).toBe(REDACTED);
  });

  it('ignores missing paths and invalid paths', () => {
    expect(redactPaths(body, ['nope.x', 'card.number.deeper', 'a..b']).changed).toBe(false);
  });

  it('never follows or writes prototypes', () => {
    const parsed = JSON.parse('{"__proto__":{"secret":"s"},"a":{"b":1}}');
    const { value } = redactPaths(parsed, ['*.secret', 'a.b']);
    expect(Object.hasOwn(value, '__proto__')).toBe(true);
    expect(value.__proto__.secret).toBe(REDACTED); // own data key, redacted like any other
    expect({}.secret).toBeUndefined();
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(redactPaths({}, ['constructor']).changed).toBe(false);
    expect(redactPaths([], ['length']).changed).toBe(false);
  });
});

describe('redactRecord', () => {
  const record = {
    headers: { authorization: 'Bearer secret', 'content-type': 'application/json' },
    contentType: 'application/json',
    rawBody: '{"card":{"number":"4242"},"ok":true}',
    parsedBody: { card: { number: '4242' }, ok: true },
    isBinary: false,
  };

  it('masks headers and body paths and rewrites the raw body', () => {
    const out = redactRecord(record, { headers: ['authorization'], bodyPaths: ['card.number'] });
    expect(out.headers.authorization).toBe(REDACTED);
    expect(out.parsedBody.card.number).toBe(REDACTED);
    expect(out.rawBody).toBe('{"card":{"number":"[REDACTED]"},"ok":true}');
    expect(out.rawBody).not.toContain('4242');
    expect(out.redacted).toBe(true);
    expect(record.headers.authorization).toBe('Bearer secret');
  });

  it('rebuilds a form body from the redacted fields', () => {
    const out = redactRecord(
      {
        headers: {},
        contentType: 'application/x-www-form-urlencoded',
        rawBody: 'user=a&password=hunter2&tag=1&tag=2',
        parsedBody: { user: 'a', password: 'hunter2', tag: ['1', '2'] },
      },
      { bodyPaths: ['password'] },
    );
    expect(out.rawBody).toBe('user=a&password=%5BREDACTED%5D&tag=1&tag=2');
  });

  it('returns the same record when nothing matches or nothing is configured', () => {
    expect(redactRecord(record, { headers: ['x-none'], bodyPaths: ['nope'] })).toBe(record);
    expect(redactRecord(record, {})).toBe(record);
    expect(redactRecord(record, undefined)).toBe(record);
  });

  it('leaves unparseable and binary bodies as they are (headers still masked)', () => {
    const out = redactRecord(
      { ...record, parsedBody: null, rawBody: '{bad json 4242' },
      { headers: ['authorization'], bodyPaths: ['card.number'] },
    );
    expect(out.rawBody).toBe('{bad json 4242');
    expect(out.headers.authorization).toBe(REDACTED);
  });
});
