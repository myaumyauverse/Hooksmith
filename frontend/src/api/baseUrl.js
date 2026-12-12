// Why: in a hosted build the UI (Vercel) and the API (Render) live on different origins. The API
// origin is baked in at build time; when it is empty, relative URLs reach the Vite proxy in dev.

/** Pure helper: prefix `path` with `base`, ignoring a trailing slash on base. */
export function joinBase(base, path) {
  const trimmed = (base ?? '').trim().replace(/\/+$/, '');
  return trimmed ? `${trimmed}${path}` : path;
}

/** Absolute API URL for hosted builds, relative path in dev. */
export const apiUrl = (path) => joinBase(import.meta.env.VITE_API_BASE_URL, path);
