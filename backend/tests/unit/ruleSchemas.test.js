import { readFileSync } from 'node:fs';
import { createRuleSchema, updateRuleSchema } from '../../src/validators/ruleSchemas.js';

const validRule = {
  name: 'Notify failed payments',
  conditions: [{ path: 'body.type', op: 'eq', value: 'payment.failed' }],
  actions: [
    {
      type: 'notify',
      provider: 'discord',
      webhookUrl: 'https://discord.com/api/webhooks/1/abc',
      message: 'Failed payment {{request.body.id}}',
    },
  ],
};

describe('ruleSchemas', () => {
  it('accepts valid rules and populates defaults', () => {
    const parsed = createRuleSchema.parse(validRule);
    expect(parsed.enabled).toBe(true);
    expect(parsed.match).toBe('all');
    expect(parsed.queue).toEqual({ concurrency: 1, ratePerMin: 60, maxRetries: 3 });
  });

  it('rejects prototype paths, unknown roots, and regex operator', () => {
    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        conditions: [{ path: 'body.__proto__.x', op: 'eq', value: '1' }],
      }),
    ).toThrow();
    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        conditions: [{ path: 'env.SECRET', op: 'exists' }],
      }),
    ).toThrow();
    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        conditions: [{ path: 'body.type', op: 'regex', value: '.*' }],
      }),
    ).toThrow();
  });

  it('rejects reserved headers in respond action and non-http URLs in forward/http_request', () => {
    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        actions: [
          {
            type: 'respond',
            status: 402,
            headers: [{ key: 'Content-Security-Policy', value: 'none' }],
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        actions: [{ type: 'forward', targetUrl: 'ftp://example.com/hook' }],
      }),
    ).toThrow();

    expect(() =>
      createRuleSchema.parse({
        ...validRule,
        actions: [{ type: 'http_request', url: 'javascript:alert(1)' }],
      }),
    ).toThrow();
  });

  it('allows templated {{vars.name}} URLs in http_request and notify', () => {
    const parsed = createRuleSchema.parse({
      ...validRule,
      actions: [
        { type: 'http_request', url: '{{vars.api_url}}/events', method: 'POST', body: '{}' },
        { type: 'notify', provider: 'slack', webhookUrl: '{{vars.slack}}', message: 'hi' },
      ],
    });
    expect(parsed.actions[0].url).toBe('{{vars.api_url}}/events');
  });

  it('requires at least one field on updateRuleSchema', () => {
    expect(() => updateRuleSchema.parse({})).toThrow();
    expect(updateRuleSchema.parse({ enabled: false })).toEqual({ enabled: false });
  });

  it('validates all built-in rule templates against createRuleSchema', () => {
    const templates = JSON.parse(
      readFileSync(new URL('../../src/templates/rules.json', import.meta.url), 'utf8'),
    );
    expect(templates.length).toBeGreaterThanOrEqual(4);
    for (const tpl of templates) {
      expect(() => createRuleSchema.parse(tpl.rule)).not.toThrow();
    }
  });
});
