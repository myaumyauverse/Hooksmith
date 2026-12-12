import { describe, expect, it, vi } from 'vitest';
import { ApiError, formatWait, request } from './client.js';

const jsonResponse = (status, body) =>
  new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('request', () => {
  it('returns parsed JSON on success and sends JSON bodies', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(201, { ok: 1 }));
    await expect(request('/api/bins', { method: 'POST', body: { alias: 'x' } })).resolves.toEqual({
      ok: 1,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/bins');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"alias":"x"}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('sends the manage token header only when given', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(200, {}));
    await request('/a', { manageToken: 'tok' });
    await request('/b');
    expect(fetchMock.mock.calls[0][1].headers['X-Manage-Token']).toBe('tok');
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty('X-Manage-Token');
  });

  it('turns an API error body into an ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(409, { error: { code: 'ALIAS_TAKEN', message: 'taken' } }),
    );
    const err = await request('/api/bins').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'ALIAS_TAKEN', message: 'taken' });
  });

  it('handles a non-JSON error response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    await expect(request('/x')).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });

  it('turns a network failure into NETWORK_ERROR', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('returns null for an empty success body', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    await expect(request('/x')).resolves.toBeNull();
  });

  it('on a 429 reads Retry-After and says how long to wait', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '42' },
        },
      ),
    );
    const err = await request('/api/bins/x').catch((e) => e);
    expect(err).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSec: 42 });
    expect(err.message).toBe('Too many requests. Try again in 42 seconds.');
  });

  it('a 429 without a usable Retry-After keeps the plain message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(429, { error: { code: 'RATE_LIMITED', message: 'Too many requests' } }),
    );
    const err = await request('/x').catch((e) => e);
    expect(err).toMatchObject({ retryAfterSec: null, message: 'Too many requests' });
  });

  it('ignores Retry-After on other statuses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'X', message: 'busy' } }), {
        status: 503,
        headers: { 'Retry-After': '5' },
      }),
    );
    const err = await request('/x').catch((e) => e);
    expect(err).toMatchObject({ retryAfterSec: null, message: 'busy' });
  });
});

describe('ApiError', () => {
  it('keeps details only when they are a list, so forms can always loop over them', () => {
    expect(new ApiError(400, 'X', 'm', [{ path: 'a', message: 'b' }]).details).toHaveLength(1);
    expect(new ApiError(429, 'X', 'm', { retryAfterSec: 5 }).details).toBeUndefined();
    expect(new ApiError(500, 'X', 'm', 'text').details).toBeUndefined();
  });
});

describe('formatWait', () => {
  it('uses the largest sensible unit, rounding up', () => {
    expect(formatWait(1)).toBe('1 second');
    expect(formatWait(59)).toBe('59 seconds');
    expect(formatWait(60)).toBe('a minute');
    expect(formatWait(61)).toBe('2 minutes');
    expect(formatWait(3600)).toBe('an hour');
    expect(formatWait(86_400)).toBe('24 hours');
  });
});
