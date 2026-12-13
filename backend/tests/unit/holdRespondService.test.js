// Why: unit tests for M15 hold registry timer/abort cleanup and manual response header sanitization.
import { describe, expect, it } from '@jest/globals';
import { createHoldRegistry } from '../../src/services/holdRespondService.js';
import { buildManualResponse } from '../../src/services/responseService.js';

describe('createHoldRegistry', () => {
  it('resolves held request before timeout and prevents double resolve', async () => {
    const registry = createHoldRegistry();
    const ac = new AbortController();

    const wait = registry.hold('req-1', 5000, ac.signal);
    expect(registry.has('req-1')).toBe(true);
    expect(registry.size()).toBe(1);

    const first = registry.resolve('req-1', { status: 201, body: 'ok' });
    const second = registry.resolve('req-1', { status: 500, body: 'late' });

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(await wait).toEqual({ kind: 'resolved', reply: { status: 201, body: 'ok' } });
    expect(registry.size()).toBe(0);
  });

  it('settles with timeout when deadline expires and cleans up map', async () => {
    const registry = createHoldRegistry();
    const res = await registry.hold('req-timeout', 20);
    expect(res).toEqual({ kind: 'timeout' });
    expect(registry.size()).toBe(0);
  });

  it('settles immediately with aborted when caller signal aborts', async () => {
    const registry = createHoldRegistry();
    const ac = new AbortController();
    const wait = registry.hold('req-abort', 5000, ac.signal);
    expect(registry.size()).toBe(1);

    ac.abort();
    expect(await wait).toEqual({ kind: 'aborted' });
    expect(registry.size()).toBe(0);

    const preAborted = new AbortController();
    preAborted.abort();
    expect(await registry.hold('req-pre', 5000, preAborted.signal)).toEqual({ kind: 'aborted' });
    expect(registry.size()).toBe(0);
  });

  it('flushes all open waiters on closeAll', async () => {
    const registry = createHoldRegistry();
    const w1 = registry.hold('r1', 5000);
    const w2 = registry.hold('r2', 5000);
    expect(registry.size()).toBe(2);

    registry.closeAll();
    expect(await w1).toEqual({ kind: 'timeout' });
    expect(await w2).toEqual({ kind: 'timeout' });
    expect(registry.size()).toBe(0);
  });
});

describe('buildManualResponse', () => {
  it('applies status, body, custom safe headers, CORS, and keeps sandbox CSP', () => {
    const out = buildManualResponse(
      { response: { cors: true, headers: [{ key: 'X-Base', value: '1' }] } },
      {
        status: 202,
        contentType: 'application/json',
        body: '{"accepted":true}',
        headers: [
          { key: 'X-Manual', value: 'yes' },
          { key: 'Content-Security-Policy', value: 'none' },
          { key: 'Connection', value: 'close' },
        ],
      },
    );
    expect(out.status).toBe(202);
    expect(out.contentType).toBe('application/json');
    expect(out.body).toBe('{"accepted":true}');
    expect(out.headers['X-Base']).toBe('1');
    expect(out.headers['X-Manual']).toBe('yes');
    expect(out.headers['Content-Security-Policy']).toBe('sandbox');
    expect(out.headers['Access-Control-Allow-Origin']).toBe('*');
  });
});
