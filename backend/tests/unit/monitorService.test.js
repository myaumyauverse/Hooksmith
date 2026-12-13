// Why: unit tests for pure M16 monitor check evaluation and state-transition notification rules.
import { describe, expect, it } from '@jest/globals';
import { evaluateMonitorCheck, shouldNotifyTransition } from '../../src/services/monitorService.js';

describe('evaluateMonitorCheck', () => {
  it('treats safeFetch errors (TIMEOUT, ECONNREFUSED, SSRF) as down', () => {
    const res = evaluateMonitorCheck(
      { expectedStatus: 200, keyword: '' },
      { status: null, latencyMs: 5001, error: { code: 'TIMEOUT', message: 'Request timed out' } },
    );
    expect(res).toEqual({
      state: 'down',
      status: null,
      latencyMs: 5001,
      error: 'TIMEOUT: Request timed out',
    });
  });

  it('checks expectedStatus or defaults to any 2xx response', () => {
    expect(
      evaluateMonitorCheck(
        { expectedStatus: null, keyword: '' },
        { status: 204, latencyMs: 12, bodySnippet: '' },
      ).state,
    ).toBe('up');

    const bad = evaluateMonitorCheck(
      { expectedStatus: 200, keyword: '' },
      { status: 204, latencyMs: 12, bodySnippet: '' },
    );
    expect(bad.state).toBe('down');
    expect(bad.error).toMatch(/Expected HTTP 200, got 204/);
  });

  it('requires keyword inside bodySnippet when configured', () => {
    const ok = evaluateMonitorCheck(
      { expectedStatus: 200, keyword: '"ok":true' },
      { status: 200, latencyMs: 8, bodySnippet: '{"ok":true}' },
    );
    expect(ok.state).toBe('up');

    const miss = evaluateMonitorCheck(
      { expectedStatus: 200, keyword: '"ok":true' },
      { status: 200, latencyMs: 8, bodySnippet: '{"ok":false}' },
    );
    expect(miss.state).toBe('down');
    expect(miss.error).toMatch(/Keyword/);
  });
});

describe('shouldNotifyTransition', () => {
  it('alerts only on failure transitions and recovery from down', () => {
    expect(shouldNotifyTransition('unknown', 'up')).toBe(false);
    expect(shouldNotifyTransition('up', 'up')).toBe(false);
    expect(shouldNotifyTransition('unknown', 'down')).toBe(true);
    expect(shouldNotifyTransition('up', 'down')).toBe(true);
    expect(shouldNotifyTransition('down', 'down')).toBe(false);
    expect(shouldNotifyTransition('down', 'up')).toBe(true);
  });
});
