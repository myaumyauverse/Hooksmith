import { describe, expect, it, vi } from 'vitest';
import { ApiError, request } from './client.js';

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
});
