import { execFileSync } from 'node:child_process';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildSnippets, pythonLiteral, shellQuote } from './snippets.js';

// The same torture cases as backend/tests/unit/curlBuilder.test.js: quotes, $, backticks, newlines.
const NASTY = [
  "it's",
  "''",
  '$HOME `id` $(whoami)',
  'line1\nline2',
  'back\\slash !bang',
  'unicode ✓ é 日本',
  '',
];

describe('shellQuote (same rule as the backend curlBuilder)', () => {
  it('matches the expected escaping', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(shellQuote('$HOME')).toBe(`'$HOME'`);
    expect(shellQuote('')).toBe(`''`);
  });

  it.each(NASTY)('a real /bin/sh gets %j back byte for byte', (value) => {
    const out = execFileSync('/bin/sh', ['-c', `printf %s ${shellQuote(value)}`], {
      encoding: 'utf8',
    });
    expect(out).toBe(value);
  });
});

describe('buildSnippets', () => {
  const url = "https://api.example.com/hook/it's-mine";

  it('quotes the URL in every language', () => {
    const s = buildSnippets(url);
    expect(s.curl).toContain(`curl -X POST 'https://api.example.com/hook/it'\\''s-mine'`);
    expect(s.fetch).toContain(`fetch("https://api.example.com/hook/it's-mine"`);
    expect(s.python).toContain(`requests.post("https://api.example.com/hook/it's-mine"`);
  });

  it('the curl snippet body survives a shell unchanged', () => {
    const body = { note: "it's $HOME `x`\nnext" };
    const { curl } = buildSnippets('http://x', body);
    const quotedBody = curl.split('--data-raw ')[1];
    const out = execFileSync('/bin/sh', ['-c', `printf %s ${quotedBody}`], { encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual(body);
  });

  it('the fetch snippet is valid JavaScript', () => {
    const { fetch: code } = buildSnippets('http://x/"quote"\n');
    // Compiled only, never run (no runIn* call): the async wrapper makes `await` legal.
    expect(() => new Script(`async () => { ${code} }`)).not.toThrow();
  });
});

describe('pythonLiteral', () => {
  it('maps JSON values to Python', () => {
    expect(pythonLiteral({ a: true, b: false, c: null, d: [1, 'x"y'] })).toBe(
      '{"a": True, "b": False, "c": None, "d": [1, "x\\"y"]}',
    );
  });
});
