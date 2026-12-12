// Why: there are no accounts, so the browser remembers which bins it created and their manage tokens.
// The token is shown by the API only once; losing it means losing the right to clear or configure the bin.
import { useCallback, useState } from 'react';

export const STORAGE_KEY = 'hooksmith.bins';
const MAX_BINS = 20;

/** Reads the saved list, ignoring anything malformed (hand-edited or from an older version). */
export function loadBins() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((b) => b && typeof b.slug === 'string');
  } catch {
    return [];
  }
}

function persist(bins) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bins));
  } catch {
    // Storage full or disabled (private mode): the app still works, it just forgets bins on reload.
  }
}

export function findLocalBin(slug) {
  return loadBins().find((b) => b.slug === slug) ?? null;
}

export function useLocalBins() {
  const [bins, setBins] = useState(loadBins);

  const addBin = useCallback(({ slug, manageToken, name }) => {
    const entry = { slug, manageToken, name, createdAt: new Date().toISOString() };
    const next = [entry, ...loadBins().filter((b) => b.slug !== slug)].slice(0, MAX_BINS);
    persist(next);
    setBins(next);
  }, []);

  // Import from an edit link: keeps the saved name and moves the bin to the top.
  const saveToken = useCallback((slug, manageToken) => {
    const saved = loadBins();
    const old = saved.find((b) => b.slug === slug);
    const entry = {
      ...old,
      slug,
      manageToken,
      createdAt: old?.createdAt ?? new Date().toISOString(),
    };
    const next = [entry, ...saved.filter((b) => b.slug !== slug)].slice(0, MAX_BINS);
    persist(next);
    setBins(next);
  }, []);

  const removeBin = useCallback((slug) => {
    const next = loadBins().filter((b) => b.slug !== slug);
    persist(next);
    setBins(next);
  }, []);

  return { bins, addBin, saveToken, removeBin };
}
