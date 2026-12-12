import { evaluateCondition, matchesRule, matchingRules } from '../../src/services/ruleEngine.js';
import { buildRuleContext } from '../../src/lib/jsonPath.js';

const sampleReq = {
  method: 'POST',
  path: '/webhooks/stripe',
  headers: { 'x-event': 'payment.failed', 'x-retry': '3' },
  query: { source: 'checkout' },
  parsedBody: {
    type: 'payment.failed',
    amount: 1500,
    paid: false,
    tags: ['urgent', 'billing'],
    customer: { email: 'alice@example.com', empty: null },
  },
  isBinary: false,
};

describe('evaluateCondition', () => {
  const ctx = buildRuleContext(sampleReq);

  it('handles eq and neq with safe type coercion and no empty-string/zero trap', () => {
    expect(evaluateCondition({ path: 'body.type', op: 'eq', value: 'payment.failed' }, ctx)).toBe(
      true,
    );
    expect(evaluateCondition({ path: 'body.amount', op: 'eq', value: '1500' }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.paid', op: 'eq', value: 'false' }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.amount', op: 'eq', value: '' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.missing', op: 'eq', value: '' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.type', op: 'neq', value: 'invoice.paid' }, ctx)).toBe(
      true,
    );
    expect(evaluateCondition({ path: 'body.missing', op: 'neq', value: 'ping' }, ctx)).toBe(true);
  });

  it('handles contains for strings and arrays', () => {
    expect(
      evaluateCondition({ path: 'body.customer.email', op: 'contains', value: '@example' }, ctx),
    ).toBe(true);
    expect(evaluateCondition({ path: 'body.tags', op: 'contains', value: 'billing' }, ctx)).toBe(
      true,
    );
    expect(evaluateCondition({ path: 'body.tags', op: 'contains', value: 'vip' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.customer', op: 'contains', value: 'alice' }, ctx)).toBe(
      false,
    );
    expect(evaluateCondition({ path: 'body.type', op: 'contains', value: '' }, ctx)).toBe(false);
  });

  it('handles startsWith', () => {
    expect(evaluateCondition({ path: 'path', op: 'startsWith', value: '/webhooks/' }, ctx)).toBe(
      true,
    );
    expect(evaluateCondition({ path: 'body.amount', op: 'startsWith', value: '15' }, ctx)).toBe(
      false,
    );
    expect(evaluateCondition({ path: 'body.type', op: 'startsWith', value: '' }, ctx)).toBe(false);
  });

  it('handles exists including null and false inversion', () => {
    expect(evaluateCondition({ path: 'headers.X-Event', op: 'exists' }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.customer.empty', op: 'exists' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.missing', op: 'exists' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.missing', op: 'exists', value: false }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.missing', op: 'exists', value: 'false' }, ctx)).toBe(
      true,
    );
  });

  it('handles gt and lt numerically without coercing booleans or empty strings', () => {
    expect(evaluateCondition({ path: 'body.amount', op: 'gt', value: 1000 }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.amount', op: 'gt', value: '1500' }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.amount', op: 'lt', value: '2000' }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'headers.x-retry', op: 'gt', value: 2 }, ctx)).toBe(true);
    expect(evaluateCondition({ path: 'body.paid', op: 'lt', value: 1 }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.amount', op: 'gt', value: '' }, ctx)).toBe(false);
  });

  it('handles in with arrays and comma-separated strings', () => {
    expect(evaluateCondition({ path: 'method', op: 'in', value: ['POST', 'PUT'] }, ctx)).toBe(true);
    expect(
      evaluateCondition(
        { path: 'body.type', op: 'in', value: 'invoice.paid, payment.failed' },
        ctx,
      ),
    ).toBe(true);
    expect(evaluateCondition({ path: 'body.amount', op: 'in', value: ['1000', '1500'] }, ctx)).toBe(
      true,
    );
    expect(evaluateCondition({ path: 'body.tags', op: 'in', value: ['urgent'] }, ctx)).toBe(false);
    expect(evaluateCondition({ path: 'body.missing', op: 'in', value: ['a'] }, ctx)).toBe(false);
  });

  it('returns false for unknown operators', () => {
    expect(evaluateCondition({ path: 'method', op: 'regex', value: '.*' }, ctx)).toBe(false);
  });
});

describe('matchesRule & matchingRules', () => {
  it('supports match: all vs any and ignores disabled or empty rules', () => {
    const allRule = {
      id: 'r1',
      enabled: true,
      match: 'all',
      conditions: [
        { path: 'method', op: 'eq', value: 'POST' },
        { path: 'body.amount', op: 'gt', value: 2000 },
      ],
    };
    const anyRule = { ...allRule, id: 'r2', match: 'any' };
    const disabledRule = { ...anyRule, id: 'r3', enabled: false };
    const emptyRule = { id: 'r4', enabled: true, match: 'all', conditions: [] };

    expect(matchesRule(allRule, sampleReq)).toBe(false);
    expect(matchesRule(anyRule, sampleReq)).toBe(true);
    expect(matchesRule(disabledRule, sampleReq)).toBe(false);
    expect(matchesRule(emptyRule, sampleReq)).toBe(false);

    expect(
      matchingRules([allRule, anyRule, disabledRule, emptyRule], sampleReq).map((r) => r.id),
    ).toEqual(['r2']);
  });
});
