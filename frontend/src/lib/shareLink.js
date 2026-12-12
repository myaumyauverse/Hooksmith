// Why: capability links. The view link is the bin URL; the edit link adds the manage token in the
// URL fragment (#manage=<token>). Browsers never send the fragment to a server, so the token stays
// out of server and proxy logs. The UI checks it against the API before saving it.

const TOKEN_RE = /^[0-9a-f]{64}$/; // 32 random bytes as hex (backend lib/manageToken.js)

/** True when the fragment is meant for us (#manage=...), valid or not, so it can be stripped. */
export function hasManageFragment(hash) {
  return typeof hash === 'string' && /^#?manage=/.test(hash);
}

/** Returns the token from "#manage=<64 hex>", or null for anything else (extra keys, bad shape). */
export function parseManageFragment(hash) {
  if (!hasManageFragment(hash)) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if ([...params.keys()].length !== 1) return null;
  const token = params.get('manage');
  return token && TOKEN_RE.test(token) ? token : null;
}

/** origin is the UI's origin (window.location.origin), not the API's. */
export function buildShareLinks(origin, slug, manageToken) {
  const view = `${origin}/b/${encodeURIComponent(slug)}`;
  return { view, edit: manageToken ? `${view}#manage=${manageToken}` : null };
}
