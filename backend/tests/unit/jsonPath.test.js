import { buildRuleContext, resolvePath, resolveRequestPath } from '../../src/lib/jsonPath.js';

describe('resolvePath', () => {
  it('reads nested objects and array indices', () => {
    const obj = { data: { object: { amount: 1500, items: [{ sku: 'A' }, { sku: 'B' }] } } };
    expect(resolvePath(obj, 'data.object.amount')).toBe(1500);
    expect(resolvePath(obj, 'data.object.items.1.sku')).toBe('B');
  });

  it('returns undefined for missing, empty, or non-object paths', () => {
    const obj = { a: 'text', arr: [1, 2] };
    expect(resolvePath(obj, '')).toBeUndefined();
    expect(resolvePath(obj, '   ')).toBeUndefined();
    expect(resolvePath(obj, null)).toBeUndefined();
    expect(resolvePath(obj, 'a.length')).toBeUndefined();
    expect(resolvePath(obj, 'arr.length')).toBeUndefined();
    expect(resolvePath(obj, 'arr.9')).toBeUndefined();
    expect(resolvePath(obj, 'arr.-1')).toBeUndefined();
    expect(resolvePath(obj, 'missing.deep')).toBeUndefined();
  });

  it('blocks prototype pollution and inherited properties', () => {
    const obj = JSON.parse('{"__proto__":{"polluted":1},"safe":{"x":2}}');
    expect(resolvePath(obj, '__proto__')).toBeUndefined();
    expect(resolvePath(obj, '__proto__.polluted')).toBeUndefined();
    expect(resolvePath(obj, 'safe.constructor')).toBeUndefined();
    expect(resolvePath(obj, 'safe.toString')).toBeUndefined();
    expect(resolvePath(obj, 'safe.prototype')).toBeUndefined();
  });
});

describe('buildRuleContext & resolveRequestPath', () => {
  it('builds context and resolves headers case-insensitively', () => {
    const ctx = buildRuleContext({
      method: 'POST',
      path: '/stripe',
      headers: { 'x-stripe-sig': 'v1=abc', 'content-type': 'application/json' },
      query: { env: 'prod' },
      parsedBody: { type: 'payment.failed', amount: 4200 },
      rawBody: '{"type":"payment.failed","amount":4200}',
      isBinary: false,
      seq: 3,
    });

    expect(resolveRequestPath(ctx, 'method')).toBe('POST');
    expect(resolveRequestPath(ctx, 'path')).toBe('/stripe');
    expect(resolveRequestPath(ctx, 'query.env')).toBe('prod');
    expect(resolveRequestPath(ctx, 'headers.X-Stripe-Sig')).toBe('v1=abc');
    expect(resolveRequestPath(ctx, 'headers.content-type')).toBe('application/json');
    expect(resolveRequestPath(ctx, 'body.type')).toBe('payment.failed');
    expect(resolveRequestPath(ctx, 'body.amount')).toBe(4200);
  });

  it('omits binary body and falls back to rawBody when parsedBody is null', () => {
    const textCtx = buildRuleContext({ parsedBody: null, rawBody: 'hello world', isBinary: false });
    expect(resolveRequestPath(textCtx, 'body')).toBe('hello world');

    const binCtx = buildRuleContext({ parsedBody: null, rawBody: 'AQID', isBinary: true });
    expect(resolveRequestPath(binCtx, 'body')).toBeUndefined();
  });

  it('blocks prototype keys in headers lookup', () => {
    const ctx = buildRuleContext({ headers: { 'x-ok': '1' } });
    expect(resolveRequestPath(ctx, 'headers.__proto__')).toBeUndefined();
    expect(resolveRequestPath(ctx, 'headers.constructor')).toBeUndefined();
    expect(resolveRequestPath(ctx, 'headers.toString')).toBeUndefined();
  });
});
