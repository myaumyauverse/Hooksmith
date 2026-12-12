// Why: copyable "send your first request" snippets for an empty bin. The hook URL may carry a custom
// alias, and people paste these into shells and editors, so every value is quoted for its language.

/**
 * POSIX single-quoting, the same rule as backend/src/lib/curlBuilder.js (shellQuote): inside single
 * quotes nothing expands, and a single quote is written as '\'' (close, escaped quote, reopen).
 * Copied, not imported: the frontend cannot import backend code.
 */
export const shellQuote = (value) => `'${String(value).replaceAll("'", `'\\''`)}'`;

/** A JSON string literal is also a valid JS and Python string literal (quotes, \n, \u escapes). */
const strLiteral = (value) => JSON.stringify(String(value));

export const SAMPLE_BODY = { event: 'test.ping', data: { id: 1, message: 'hello from hooksmith' } };

export function buildSnippets(hookUrl, body = SAMPLE_BODY) {
  const json = JSON.stringify(body);
  return {
    curl: [
      `curl -X POST ${shellQuote(hookUrl)} \\`,
      `  -H 'content-type: application/json' \\`,
      `  --data-raw ${shellQuote(json)}`,
    ].join('\n'),
    fetch: [
      `await fetch(${strLiteral(hookUrl)}, {`,
      `  method: 'POST',`,
      `  headers: { 'content-type': 'application/json' },`,
      `  body: JSON.stringify(${JSON.stringify(body)}),`,
      `});`,
    ].join('\n'),
    python: [
      'import requests',
      '',
      `requests.post(${strLiteral(hookUrl)}, json=${pythonLiteral(body)})`,
    ].join('\n'),
  };
}

/** JSON → Python literal (true/false/null differ); strings use the JSON escape rules above. */
export function pythonLiteral(value) {
  if (value === null || value === undefined) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'None';
  if (typeof value === 'string') return strLiteral(value);
  if (Array.isArray(value)) return `[${value.map(pythonLiteral).join(', ')}]`;
  const entries = Object.entries(value).map(([k, v]) => `${strLiteral(k)}: ${pythonLiteral(v)}`);
  return `{${entries.join(', ')}}`;
}
