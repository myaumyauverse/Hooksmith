// Why: custom bin URLs (/hook/my-stripe-test) are stored as the bin slug, so they must be URL-safe,
// must not shadow app routes, and must not look like something we serve ourselves.
// The pattern is fixed in code (not user-supplied) and has no nested quantifiers, so it cannot backtrack.
const ALIAS_PATTERN = /^[a-z0-9-]{3,32}$/;

export const RESERVED_ALIASES = new Set([
  'admin',
  'api',
  'app',
  'assets',
  'bin',
  'bins',
  'dashboard',
  'docs',
  'health',
  'help',
  'hook',
  'hooks',
  'hooksmith',
  'login',
  'logout',
  'new',
  'public',
  'root',
  'settings',
  'signup',
  'static',
  'status',
  'stream',
  'system',
  'www',
]);

/** @returns {string|null} why the alias is invalid, or null if it is fine. Expects a lowercased string. */
export function aliasProblem(alias) {
  if (typeof alias !== 'string' || !ALIAS_PATTERN.test(alias)) {
    return 'must be 3-32 characters: lowercase letters, digits and hyphens';
  }
  if (alias.startsWith('-') || alias.endsWith('-')) return 'must not start or end with a hyphen';
  if (RESERVED_ALIASES.has(alias)) return `"${alias}" is reserved`;
  return null;
}
