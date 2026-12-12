// Why: turns the request-list query (?q=&method=&status=&since=&until=&pinned=&tag=&sort=) into a
// MongoDB filter. The same filter drives the list and the export, so "export what I see" holds.
//
// Search approach (no unindexed regex scans over user patterns):
// - Every query is scoped to one bin ({binSlug, seq} index), and a bin holds at most 5000 requests
//   (retention.maxRequests), so the scan is bounded by design, not by luck.
// - `q` is a literal: every regex metacharacter is escaped, so the pattern is a plain substring and
//   matching is linear (no ReDoS). It is capped at 100 characters.
// - The query also gets maxTimeMS in the service, so even a bin full of 1MB bodies cannot hold the
//   database for long.

export const Q_MAX = 100;
export const SORTS = ['desc', 'asc'];

/** Escapes every regex metacharacter: the result matches the input literally. */
export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** "500" → exact; "5xx" → 500..599. */
function statusFilter(status) {
  const cls = /^([1-5])xx$/i.exec(status);
  if (cls) {
    const base = Number(cls[1]) * 100;
    return { $gte: base, $lte: base + 99 };
  }
  return Number(status);
}

/**
 * @param {string} binSlug
 * @param {{ q?: string, method?: string[], status?: string, since?: Date, until?: Date,
 *           pinned?: boolean, tag?: string, cursor?: number, sort?: 'asc'|'desc' }} query
 *   already validated by listRequestsQuerySchema
 * @returns {{ filter: object, sort: object }}
 */
export function buildRequestFilter(binSlug, query = {}) {
  const filter = { binSlug };
  const asc = query.sort === 'asc';

  if (query.method?.length) filter.method = { $in: query.method };
  if (query.status !== undefined) filter.responseStatus = statusFilter(query.status);
  if (query.since || query.until) {
    filter.receivedAt = {};
    if (query.since) filter.receivedAt.$gte = query.since;
    if (query.until) filter.receivedAt.$lte = query.until;
  }
  if (query.pinned !== undefined) filter.pinned = query.pinned;
  if (query.tag) filter.tags = query.tag;
  if (query.q) {
    const re = { $regex: escapeRegex(query.q), $options: 'i' };
    filter.$or = [{ path: re }, { fullUrl: re }, { rawBody: re }, { note: re }, { tags: re }];
  }
  if (query.cursor !== undefined) filter.seq = asc ? { $gt: query.cursor } : { $lt: query.cursor };

  return { filter, sort: { seq: asc ? 1 : -1 } };
}
