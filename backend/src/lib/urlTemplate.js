// Why: ensures a templated outbound URL has a fixed host before any request data is substituted.
// Request-controlled values are URL-encoded, but encodeURIComponent leaves "." alone, so a template
// like "https://api.x.com{{request.query.p}}" would still let ".evil.com" change the hostname.

const LEADING_VAR = /^\{\{\s*vars\.[A-Za-z_][A-Za-z0-9_]{0,39}\s*\}\}(.*)$/;
const SCHEME = /^https?:\/\/(.*)$/i;

/**
 * True only when the template's host cannot be altered by substituted request values:
 * - starts with http(s):// and the authority (up to /, ?, # or end) is non-empty and has no `{{`; or
 * - starts with `{{vars.name}}` immediately followed by `/`, `?`, `#`, or end of string.
 */
export function isFixedHostUrlTemplate(template) {
  if (typeof template !== 'string' || !template || /[\r\n\s]/.test(template)) return false;

  const varMatch = LEADING_VAR.exec(template);
  if (varMatch) {
    const rest = varMatch[1];
    return rest === '' || rest[0] === '/' || rest[0] === '?' || rest[0] === '#';
  }

  const schemeMatch = SCHEME.exec(template);
  if (!schemeMatch) return false;
  const afterScheme = schemeMatch[1];
  const sepIdx = afterScheme.search(/[/?#]/);
  const authority = sepIdx === -1 ? afterScheme : afterScheme.slice(0, sepIdx);
  return authority.length > 0 && !authority.includes('{{');
}
