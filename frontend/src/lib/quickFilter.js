// Why: the in-browser quick filter for the request list (server-side search is M10). Every word must
// match the method, path, response status or #seq, so "post 500" finds failed POSTs. Plain substring
// checks only, no user-supplied regex.

export function matchesQuickFilter(request, query) {
  const words = String(query ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    request.method,
    request.path,
    request.responseStatus == null ? '' : String(request.responseStatus),
    `#${request.seq}`,
  ]
    .join(' ')
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}
