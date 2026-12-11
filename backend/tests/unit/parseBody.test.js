import { describe, it, expect } from '@jest/globals';
import { parseBody, mimeOf } from '../../src/lib/parseBody.js';

const buf = (s) => Buffer.from(s);

describe('parseBody', () => {
  it('parses JSON and keeps the raw text', () => {
    const r = parseBody(buf('{"a":1,"b":[true,null]}'), 'application/json');
    expect(r).toEqual({
      rawBody: '{"a":1,"b":[true,null]}',
      isBinary: false,
      parsedBody: { a: 1, b: [true, null] },
      sizeBytes: 23,
    });
  });

  it('handles JSON with a charset and vendor +json types', () => {
    expect(parseBody(buf('[1]'), 'Application/JSON; charset=utf-8').parsedBody).toEqual([1]);
    expect(parseBody(buf('{"x":1}'), 'application/vnd.api+json').parsedBody).toEqual({ x: 1 });
  });

  it('keeps malformed JSON raw with parsedBody null', () => {
    const r = parseBody(buf('{bad json'), 'application/json');
    expect(r.rawBody).toBe('{bad json');
    expect(r.parsedBody).toBeNull();
    expect(r.isBinary).toBe(false);
  });

  it('parses urlencoded forms, turning repeated keys into arrays', () => {
    const r = parseBody(buf('a=1&b=two+words&a=3&c='), 'application/x-www-form-urlencoded');
    expect(r.parsedBody).toEqual({ a: ['1', '3'], b: 'two words', c: '' });
  });

  it('does not let a __proto__ key pollute prototypes', () => {
    const form = parseBody(buf('__proto__=x&ok=1'), 'application/x-www-form-urlencoded');
    expect(Object.getPrototypeOf(form.parsedBody)).toBe(Object.prototype);
    expect(Object.hasOwn(form.parsedBody, '__proto__')).toBe(true);
    const json = parseBody(buf('{"__proto__":{"polluted":true}}'), 'application/json');
    expect(json.parsedBody.polluted).toBeUndefined();
    expect({}.polluted).toBeUndefined();
  });

  it('stores multipart raw without parsing', () => {
    const body = '--X\r\nContent-Disposition: form-data; name="f"\r\n\r\nv\r\n--X--\r\n';
    const r = parseBody(buf(body), 'multipart/form-data; boundary=X');
    expect(r.rawBody).toBe(body);
    expect(r.parsedBody).toBeNull();
  });

  it('stores plain text and xml raw', () => {
    expect(parseBody(buf('hello'), 'text/plain')).toMatchObject({
      rawBody: 'hello',
      parsedBody: null,
    });
    expect(parseBody(buf('<a/>'), 'application/xml').rawBody).toBe('<a/>');
  });

  it('does not parse JSON-looking text sent without a JSON content type', () => {
    expect(parseBody(buf('{"a":1}'), undefined).parsedBody).toBeNull();
  });

  it('stores binary data as base64', () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe]);
    const r = parseBody(bytes, 'image/png');
    expect(r).toEqual({
      rawBody: bytes.toString('base64'),
      isBinary: true,
      parsedBody: null,
      sizeBytes: 7,
    });
  });

  it('treats valid UTF-8 containing NUL bytes as binary', () => {
    expect(parseBody(buf('a\u0000b'), 'application/octet-stream').isBinary).toBe(true);
  });

  it('keeps non-ASCII text as text', () => {
    const r = parseBody(buf('{"name":"Zoë ✓"}'), 'application/json');
    expect(r.isBinary).toBe(false);
    expect(r.parsedBody).toEqual({ name: 'Zoë ✓' });
    expect(r.sizeBytes).toBe(Buffer.byteLength('{"name":"Zoë ✓"}'));
  });

  it.each([undefined, null, {}, '', Buffer.alloc(0)])('treats %p as an empty body', (body) => {
    expect(parseBody(body, 'application/json')).toEqual({
      rawBody: '',
      isBinary: false,
      parsedBody: null,
      sizeBytes: 0,
    });
  });
});

describe('mimeOf', () => {
  it('strips parameters and lowercases', () => {
    expect(mimeOf(' Text/Plain ; charset=UTF-8')).toBe('text/plain');
    expect(mimeOf(undefined)).toBe('');
  });
});
