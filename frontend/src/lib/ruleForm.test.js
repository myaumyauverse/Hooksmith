import { describe, expect, it } from 'vitest';
import { defaultAction, formToRule, parseHeaderLines, ruleToForm } from './ruleForm.js';

const RULE = {
  id: 'r1',
  name: 'Big payments',
  enabled: true,
  match: 'any',
  conditions: [
    { path: 'body.amount', op: 'gt', value: 1000 },
    { path: 'headers.x-test', op: 'exists' },
  ],
  actions: [
    {
      type: 'respond',
      status: 402,
      contentType: 'application/json',
      body: '{"error":"limit"}',
      headers: [{ key: 'Retry-After', value: '30' }],
    },
    {
      type: 'http_request',
      method: 'PUT',
      url: '{{vars.api}}/events',
      headers: [{ key: 'Authorization', value: 'Bearer {{vars.token}}' }],
      body: '{}',
    },
    { type: 'notify', provider: 'discord', webhookUrl: '{{vars.d}}', message: 'hi' },
    { type: 'forward', targetUrl: 'https://example.com/x' },
  ],
  queue: { concurrency: 2, ratePerMin: 30, maxRetries: 5 },
};

describe('rule form round trip', () => {
  it('keeps every field, including action headers, through edit and save', () => {
    const { id, enabled, ...expected } = RULE;
    void id;
    void enabled;
    expected.conditions = [
      { path: 'body.amount', op: 'gt', value: '1000' },
      { path: 'headers.x-test', op: 'exists' },
    ];
    expect(formToRule(ruleToForm(RULE))).toEqual(expected);
  });

  it('fills defaults for an empty rule and trims text fields', () => {
    const form = ruleToForm({});
    expect(form.conditions).toHaveLength(1);
    expect(form.actions[0].type).toBe('forward');
    form.name = '  My rule  ';
    form.actions = [{ ...defaultAction('forward'), targetUrl: '  https://x.test/  ' }];
    const rule = formToRule(form);
    expect(rule.name).toBe('My rule');
    expect(rule.actions[0]).toEqual({ type: 'forward', targetUrl: 'https://x.test/' });
    expect(rule.queue).toEqual({ concurrency: 1, ratePerMin: 60, maxRetries: 3 });
  });

  it('keeps maxRetries 0 instead of falling back to the default', () => {
    const form = ruleToForm({ queue: { maxRetries: 0 } });
    expect(formToRule(form).queue.maxRetries).toBe(0);
  });
});

describe('parseHeaderLines', () => {
  it('parses "Name: value" lines, keeping colons inside values', () => {
    expect(parseHeaderLines('X-A: 1\n\n  Authorization: Bearer a:b  ')).toEqual([
      { key: 'X-A', value: '1' },
      { key: 'Authorization', value: 'Bearer a:b' },
    ]);
  });
  it('names the bad line', () => {
    expect(() => parseHeaderLines('X-A: 1\nnope')).toThrow(/line 2/);
  });
});
