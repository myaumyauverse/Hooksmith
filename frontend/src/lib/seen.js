// Why: unread markers without accounts. Per bin, this browser remembers the highest seq it has
// "seen" (everything at or below is read) plus the few newer ones opened individually. Stored in
// localStorage under one key; anything malformed is ignored.

export const SEEN_KEY = 'hooksmith.seen';
const MAX_OPENED = 200;
const MAX_BINS = 50;

function loadAll() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** @returns {{ lastSeen: number|null, opened: number[] }} lastSeen null = never visited */
export function loadSeen(slug) {
  const entry = Object.hasOwn(loadAll(), slug) ? loadAll()[slug] : null;
  if (!entry || !Number.isInteger(entry.lastSeen)) return { lastSeen: null, opened: [] };
  const opened = Array.isArray(entry.opened) ? entry.opened.filter(Number.isInteger) : [];
  return { lastSeen: entry.lastSeen, opened };
}

export function saveSeen(slug, { lastSeen, opened }) {
  try {
    const all = loadAll();
    delete all[slug];
    const kept = Object.entries(all).slice(-(MAX_BINS - 1));
    const next = Object.fromEntries([
      ...kept,
      [slug, { lastSeen, opened: opened.filter((s) => s > lastSeen).slice(-MAX_OPENED) }],
    ]);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled: markers just reset on reload.
  }
}

export const isUnread = (request, { lastSeen, opened }) =>
  lastSeen !== null && request.seq > lastSeen && !opened.includes(request.seq);
