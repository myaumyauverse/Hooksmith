// Why: turn captured requests into downloadable JSON, CSV and HAR. Pure functions over one document
// at a time, so the service can stream any number of rows without holding them all in memory.
//
// CSV formula injection: a spreadsheet runs a cell that starts with = + - @ (or tab / CR) as a formula,
// and every value here came from whoever sent the webhook. Such cells get a leading ' so they are
// shown as text (OWASP's advice). Numbers we produce ourselves are left alone.

const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV cell: formula-neutralised, quoted when needed (RFC 4180). */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  let text = typeof value === 'string' ? value : JSON.stringify(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const iso = (d) => (d ? new Date(d).toISOString() : '');

export const CSV_COLUMNS = [
  ['seq', (r) => r.seq],
  ['received_at', (r) => iso(r.receivedAt)],
  ['method', (r) => r.method],
  ['path', (r) => r.path],
  ['url', (r) => r.fullUrl],
  ['query', (r) => (r.query && Object.keys(r.query).length ? r.query : '')],
  ['content_type', (r) => r.contentType],
  ['size_bytes', (r) => r.sizeBytes],
  ['ip', (r) => r.ip],
  ['user_agent', (r) => r.userAgent],
  ['response_status', (r) => r.responseStatus],
  ['chaos', (r) => r.chaosReason],
  ['signature_valid', (r) => (r.signature?.checked ? r.signature.valid : '')],
  ['tags', (r) => (r.tags ?? []).join(';')],
  ['pinned', (r) => Boolean(r.pinned)],
  ['note', (r) => r.note],
  ['headers', (r) => r.headers],
  ['body_encoding', (r) => (r.isBinary ? 'base64' : 'text')],
  ['body', (r) => r.rawBody],
];

// The BOM makes Excel read the file as UTF-8.
export const csvHeader = () => `\uFEFF${CSV_COLUMNS.map(([name]) => name).join(',')}\r\n`;
export const csvRow = (doc) => `${CSV_COLUMNS.map(([, get]) => csvCell(get(doc))).join(',')}\r\n`;

/** {a: '1', b: ['x', 'y']} → [{name:'a',value:'1'}, {name:'b',value:'x'}, {name:'b',value:'y'}] */
function nameValues(obj) {
  const out = [];
  for (const [name, value] of Object.entries(obj ?? {})) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v !== undefined && v !== null)
        out.push({ name, value: typeof v === 'string' ? v : JSON.stringify(v) });
    }
  }
  return out;
}

/**
 * One HAR 1.2 entry (http://www.softwareishard.com/blog/har-12-spec/). The request is what the sender
 * sent to Hooksmith; the response holds only the status Hooksmith answered with.
 */
export function harEntry(doc, baseUrl) {
  const latency = doc.responseLatencyMs ?? 0;
  const entry = {
    startedDateTime: iso(doc.receivedAt),
    time: latency,
    request: {
      method: doc.method,
      url: `${baseUrl}${doc.fullUrl ?? doc.path ?? '/'}`,
      httpVersion: 'HTTP/1.1',
      cookies: [],
      headers: nameValues(doc.headers),
      queryString: nameValues(doc.query),
      headersSize: -1,
      bodySize: doc.sizeBytes ?? 0,
    },
    response: {
      status: doc.responseStatus ?? 0,
      statusText: '',
      httpVersion: 'HTTP/1.1',
      cookies: [],
      headers: [],
      content: { size: -1, mimeType: '' },
      redirectURL: '',
      headersSize: -1,
      bodySize: -1,
    },
    cache: {},
    timings: { send: 0, wait: latency, receive: 0 },
  };
  if (doc.rawBody) {
    entry.request.postData = {
      mimeType: doc.contentType ?? '',
      text: doc.rawBody,
      ...(doc.isBinary ? { encoding: 'base64' } : {}),
    };
  }
  if (doc.note) entry.comment = doc.note;
  return entry;
}

export const HAR_CREATOR = { name: 'Hooksmith', version: '1.0' };
