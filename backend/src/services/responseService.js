// Why: decides what the catcher sends back for a bin. Pure and framework-free so later milestones
// (headers and CORS in M5, templating in M7) extend one function instead of the controller.
// It never throws: a broken stored value falls back to the default, because the catcher must not fail.

export const DEFAULT_RESPONSE = Object.freeze({
  status: 200,
  contentType: 'application/json',
  body: '{"ok":true}',
});

const validStatus = (s) => Number.isInteger(s) && s >= 200 && s <= 599;
// Same guard as the PATCH validator in spirit: a header value with CR/LF must never reach res.type().
const validContentType = (t) => typeof t === 'string' && t.length > 0 && !/[\r\n]/.test(t);

/**
 * @param {{ response?: { status?: number, contentType?: string, body?: string } }} bin
 * @returns {{ status: number, contentType: string, body: string }}
 */
export function buildResponse(bin) {
  const cfg = bin?.response ?? {};
  return {
    status: validStatus(cfg.status) ? cfg.status : DEFAULT_RESPONSE.status,
    contentType: validContentType(cfg.contentType) ? cfg.contentType : DEFAULT_RESPONSE.contentType,
    body: typeof cfg.body === 'string' ? cfg.body : DEFAULT_RESPONSE.body,
  };
}
