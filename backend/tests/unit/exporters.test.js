import { describe, it, expect } from '@jest/globals';
import { CSV_COLUMNS, csvCell, csvHeader, csvRow, harEntry } from '../../src/lib/exporters.js';

describe('csvCell', () => {
  it.each([
    ['=HYPERLINK("http://evil","x")', `"'=HYPERLINK(""http://evil"",""x"")"`],
    ['+1+1', "'+1+1"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tcmd', "'\tcmd"],
    ['\r=1', `"'\r=1"`],
  ])('neutralises a formula: %j', (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it('quotes commas, quotes and newlines, and leaves plain text alone', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a=b')).toBe('a=b'); // = only matters at the start
  });

  it('writes our own numbers and booleans as is (a negative number is not a formula)', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(false)).toBe('false');
    expect(csvCell(null)).toBe('');
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });
});

describe('csvRow', () => {
  const doc = {
    seq: 3,
    receivedAt: new Date('2026-01-02T03:04:05Z'),
    method: 'POST',
    path: '/x',
    fullUrl: '/hook/b/x?y=1',
    query: { y: '1' },
    headers: { 'x-evil': '=cmd' },
    rawBody: '=1+1',
    tags: ['a', 'b'],
    pinned: true,
    note: '@me',
    signature: { checked: true, valid: false },
  };

  it('has one cell per column, in header order', () => {
    const header = csvHeader();
    expect(header.startsWith('﻿seq,received_at,method')).toBe(true);
    const row = csvRow(doc);
    expect(row.endsWith('\r\n')).toBe(true);
    expect(row).toContain('3,2026-01-02T03:04:05.000Z,POST,/x');
    expect(row).toContain(",a;b,true,'@me,");
    expect(row.trimEnd().endsWith(",text,'=1+1")).toBe(true);
    expect(CSV_COLUMNS).toHaveLength(header.trim().split(',').length);
  });

  it('never emits a cell that starts with a formula character', () => {
    // Parse back the simple (unquoted) cells and check none is a live formula.
    const cells = csvRow(doc).trimEnd().split(',');
    for (const c of cells) expect(c).not.toMatch(/^[=+@\t\r]/);
  });
});

describe('harEntry', () => {
  it('builds a HAR 1.2 entry with repeated headers, query and post data', () => {
    const entry = harEntry(
      {
        receivedAt: new Date('2026-01-01T00:00:00Z'),
        method: 'POST',
        fullUrl: '/hook/b/pay?x=1&x=2',
        headers: { 'set-cookie': ['a=1', 'b=2'], 'content-type': 'application/json' },
        query: { x: ['1', '2'] },
        rawBody: '{"a":1}',
        contentType: 'application/json',
        sizeBytes: 7,
        responseStatus: 202,
        responseLatencyMs: 12,
        note: 'n',
      },
      'https://api.test',
    );
    expect(entry.request.url).toBe('https://api.test/hook/b/pay?x=1&x=2');
    expect(entry.request.headers).toEqual([
      { name: 'set-cookie', value: 'a=1' },
      { name: 'set-cookie', value: 'b=2' },
      { name: 'content-type', value: 'application/json' },
    ]);
    expect(entry.request.queryString).toHaveLength(2);
    expect(entry.request.postData).toEqual({ mimeType: 'application/json', text: '{"a":1}' });
    expect(entry.response.status).toBe(202);
    expect(entry.time).toBe(12);
    expect(entry.comment).toBe('n');
  });

  it('marks binary bodies as base64 and omits empty bodies', () => {
    expect(harEntry({ rawBody: 'AAE=', isBinary: true }, '').request.postData.encoding).toBe(
      'base64',
    );
    expect(harEntry({ rawBody: '' }, '').request).not.toHaveProperty('postData');
  });
});
