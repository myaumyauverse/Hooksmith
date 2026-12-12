import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { buildCurl, shellQuote } from '../../src/lib/curlBuilder.js';

const BASE = 'https://hooks.example.com';
const req = (overrides = {}) => ({
  method: 'POST',
  fullUrl: '/hook/abc',
  headers: {},
  rawBody: '',
  isBinary: false,
  ...overrides,
});

// The real proof of the quoting: run the command in /bin/sh with a fake `curl` first on PATH that
// prints each argument it received (NUL-separated) and then its stdin. If the shell expanded or
// split anything, the arguments would not match the captured values.
let binDir;
const runInShell = (command) => {
  const out = execFileSync('/bin/sh', ['-c', command], {
    env: { PATH: `${binDir}:${process.env.PATH}` },
  });
  const [argsPart, stdin = ''] = out.toString('latin1').split('\0--STDIN--\0');
  return { args: argsPart.split('\0'), stdin };
};

beforeAll(() => {
  binDir = mkdtempSync(path.join(tmpdir(), 'fake-curl-'));
  const fake = path.join(binDir, 'curl');
  writeFileSync(
    fake,
    '#!/bin/sh\nfor a in "$@"; do printf \'%s\\0\' "$a"; done\nprintf -- \'--STDIN--\\0\'\n' +
      'case "$*" in *@-*) cat ;; esac\n',
  );
  chmodSync(fake, 0o755);
});

afterAll(() => rmSync(binDir, { recursive: true, force: true }));

const utf8 = (s) => Buffer.from(s, 'utf8').toString('latin1');

describe('shellQuote', () => {
  it("wraps in single quotes and escapes a single quote as '\\''", () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(shellQuote('')).toBe("''");
  });
});

describe('buildCurl: method flags', () => {
  it('omits -X for GET without a body', () => {
    expect(buildCurl(req({ method: 'GET' }), BASE)).toBe(
      `curl 'https://hooks.example.com/hook/abc'`,
    );
  });

  it('omits -X for POST with a body (implied by --data-binary)', () => {
    expect(buildCurl(req({ rawBody: 'x' }), BASE)).not.toContain('-X');
  });

  it('adds -X for POST without a body, and for PUT, PATCH and DELETE', () => {
    expect(buildCurl(req(), BASE)).toContain("-X 'POST'");
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      expect(buildCurl(req({ method, rawBody: '{}' }), BASE)).toContain(`-X '${method}'`);
    }
  });

  it('uses -X GET when a GET carried a body', () => {
    expect(buildCurl(req({ method: 'GET', rawBody: 'x' }), BASE)).toContain("-X 'GET'");
  });

  it('uses --head for HEAD instead of -X HEAD', () => {
    const cmd = buildCurl(req({ method: 'HEAD' }), BASE);
    expect(cmd).toContain('--head');
    expect(cmd).not.toContain('-X');
  });
});

describe('buildCurl: URL and headers', () => {
  it('keeps the path and query string and trims a trailing slash from the base', () => {
    const cmd = buildCurl(req({ method: 'GET', fullUrl: '/hook/abc/x?a=1&b=2' }), `${BASE}/`);
    expect(cmd).toBe(`curl 'https://hooks.example.com/hook/abc/x?a=1&b=2'`);
  });

  it('skips hop-by-hop, length and proxy headers', () => {
    const cmd = buildCurl(
      req({
        headers: {
          host: 'hooks.example.com',
          'content-length': '2',
          connection: 'keep-alive',
          'transfer-encoding': 'chunked',
          expect: '100-continue',
          'x-forwarded-for': '1.2.3.4',
          'x-forwarded-proto': 'https',
          'cf-ray': 'abc',
          'rndr-id': 'r1',
          'x-real-ip': '1.2.3.4',
          'content-type': 'application/json',
        },
      }),
      BASE,
    );
    expect(cmd.match(/-H /g)).toHaveLength(1);
    expect(cmd).toContain(`-H 'content-type: application/json'`);
  });

  it('repeats a header that arrived several times', () => {
    const cmd = buildCurl(req({ headers: { 'set-cookie': ['a=1', 'b=2'] } }), BASE);
    expect(cmd).toContain(`-H 'set-cookie: a=1'`);
    expect(cmd).toContain(`-H 'set-cookie: b=2'`);
  });
});

describe('buildCurl: quoting torture (run through /bin/sh)', () => {
  const nasty = [
    ['single quote', `it's`],
    ['double quote', `say "hi"`],
    ['dollar and command substitution', '$HOME $(id) ${PATH} `whoami`'],
    ['backslashes', 'a\\nb\\\\c\\'],
    ['history and glob chars', '!! * ? [a] ~ & ; | < > #'],
    ['newlines and tabs', 'line1\nline2\r\n\tend'],
    ['unicode and emoji', 'héllo — 日本 🚀'],
    ['only quotes', `'''`],
  ];

  it.each(nasty)('passes a body with %s through unchanged', (_label, body) => {
    const { args } = runInShell(buildCurl(req({ rawBody: body }), BASE));
    expect(args.at(-1)).toBe(utf8(body));
    expect(args.at(-2)).toBe('--data-binary');
  });

  it.each(nasty)('passes a header value with %s through unchanged', (_label, value) => {
    const { args } = runInShell(
      buildCurl(req({ method: 'GET', headers: { 'x-test': value } }), BASE),
    );
    expect(args).toContain(utf8(`x-test: ${value}`));
  });

  it('passes a URL with quotes and $ through unchanged', () => {
    const fullUrl = "/hook/abc?q=it's&x=$(id)";
    const { args } = runInShell(buildCurl(req({ method: 'GET', fullUrl }), BASE));
    expect(args).toEqual([`${BASE}${fullUrl}`]);
  });

  it('pipes a binary body through base64 -d and sends the exact bytes', () => {
    const bytes = Buffer.from([0, 1, 2, 255, 254, 39, 10, 36]);
    const cmd = buildCurl(req({ rawBody: bytes.toString('base64'), isBinary: true }), BASE);
    expect(cmd.startsWith("printf '%s' ")).toBe(true);
    expect(cmd).toContain('--data-binary @-');
    const { args, stdin } = runInShell(cmd);
    expect(args.slice(-2)).toEqual(['--data-binary', '@-']);
    expect(Buffer.from(stdin, 'latin1')).toEqual(bytes);
  });

  it('produces a command that the shell runs as one curl call', () => {
    const cmd = buildCurl(
      req({ rawBody: '{"a":"b"}', headers: { 'content-type': 'application/json', 'x-a': "'" } }),
      BASE,
    );
    const { args } = runInShell(cmd);
    expect(args).toEqual([
      `${BASE}/hook/abc`,
      '-H',
      'content-type: application/json',
      '-H',
      "x-a: '",
      '--data-binary',
      '{"a":"b"}',
    ]);
  });
});
