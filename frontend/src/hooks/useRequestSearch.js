// Why: server-side search over the whole history (M10). While a search is active the list shows its
// results instead of the live inbox; "Load more" pages with the seq cursor. Each new search aborts the
// one before, so a slow old answer never replaces a newer one.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listRequests } from '../api/endpoints.js';
import { hasFilters } from '../lib/requestFilters.js';

export const SEARCH_PAGE = 50;

/**
 * @param {string} slug
 * @param {object|null} filters  null or empty = no search
 * @param {'desc'|'asc'} sort
 */
export function useRequestSearch(slug, filters, sort) {
  const active = hasFilters(filters);
  const [state, setState] = useState({
    results: [],
    total: 0,
    loading: false,
    error: null,
    cursor: null,
  });
  const ctrl = useRef(null);

  useEffect(() => {
    ctrl.current?.abort();
    if (!active) {
      setState({ results: [], total: 0, loading: false, error: null, cursor: null });
      return undefined;
    }
    const c = new AbortController();
    ctrl.current = c;
    setState({ results: [], total: 0, loading: true, error: null, cursor: null });
    listRequests(slug, { limit: SEARCH_PAGE, filters, sort }, { signal: c.signal })
      .then(({ items, nextCursor, total }) =>
        setState({
          results: items,
          total: total ?? items.length,
          loading: false,
          error: null,
          cursor: nextCursor,
        }),
      )
      .catch((err) => {
        if (err?.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: err }));
      });
    return () => c.abort();
  }, [slug, filters, sort, active]);

  const loadMore = useCallback(async () => {
    if (state.cursor === null) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const { items, nextCursor } = await listRequests(slug, {
        limit: SEARCH_PAGE,
        cursor: state.cursor,
        filters,
        sort,
      });
      setState((s) => ({
        ...s,
        results: [...s.results, ...items],
        loading: false,
        error: null,
        cursor: nextCursor,
      }));
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err }));
    }
  }, [slug, filters, sort, state.cursor]);

  /** Keeps search results in step with edits made from the inspector. */
  const patchResult = useCallback((id, update) => {
    setState((s) => ({
      ...s,
      results: update
        ? s.results.map((r) => (r.id === id ? update(r) : r))
        : s.results.filter((r) => r.id !== id),
      total: update ? s.total : Math.max(0, s.total - 1),
    }));
  }, []);

  return {
    active,
    results: state.results,
    total: state.total,
    loading: state.loading,
    error: state.error,
    hasMore: state.cursor !== null,
    loadMore,
    patchResult,
  };
}
