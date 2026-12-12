// Why: the server-side search filters (M10) as plain data: which ones are set, and how they become a
// query string for the list and the export (the same filters drive both).

export const EMPTY_FILTERS = Object.freeze({
  q: '',
  method: '',
  status: '',
  pinned: false,
  since: '',
});

export const SINCE_OPTIONS = [
  ['', 'Any time'],
  ['1h', 'Last hour'],
  ['1d', 'Last 24 hours'],
  ['7d', 'Last 7 days'],
];
const SINCE_MS = { '1h': 3600e3, '1d': 86400e3, '7d': 7 * 86400e3 };

/** True when any filter would narrow the list. */
export const hasFilters = (f) =>
  Boolean(f && (f.q?.trim() || f.method || f.status?.trim() || f.pinned || f.since));

/** Filters (+ sort, paging, format) → API params; empty values are left out. */
export function toQueryParams({ filters, sort, ...extra } = {}, now = Date.now()) {
  // The workspace holds null until a search is run; a default parameter only covers undefined.
  filters ??= EMPTY_FILTERS;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.method) params.set('method', filters.method);
  if (filters.status?.trim()) params.set('status', filters.status.trim());
  if (filters.pinned) params.set('pinned', 'true');
  if (SINCE_MS[filters.since])
    params.set('since', new Date(now - SINCE_MS[filters.since]).toISOString());
  if (sort === 'asc') params.set('sort', 'asc');
  return params.toString();
}

/** Mirrors the server's checks so a bad status is caught before a round trip. */
export function validateFilters(f) {
  const errors = {};
  if (f.status?.trim() && !/^([1-5]\d\d|[1-5]xx)$/i.test(f.status.trim())) {
    errors.status = 'Use a code like 404 or a class like 5xx';
  }
  if ((f.q ?? '').trim().length > 100) errors.q = 'At most 100 characters';
  return errors;
}
