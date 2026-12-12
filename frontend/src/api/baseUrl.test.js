import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, joinBase } from './baseUrl.js';
import { streamUrl } from './endpoints.js';

describe('joinBase', () => {
  it('returns the path unchanged when no base is set (dev proxy)', () => {
    expect(joinBase('', '/api/bins')).toBe('/api/bins');
    expect(joinBase(undefined, '/api/bins')).toBe('/api/bins');
    expect(joinBase('   ', '/api/bins')).toBe('/api/bins');
  });

  it('prefixes the base and drops trailing slashes', () => {
    expect(joinBase('https://api.example.com', '/api/bins')).toBe(
      'https://api.example.com/api/bins',
    );
    expect(joinBase('https://api.example.com//', '/api/bins')).toBe(
      'https://api.example.com/api/bins',
    );
  });
});

describe('apiUrl with VITE_API_BASE_URL', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('uses the build-time base for API calls and the live stream', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://hooks.example.com/');
    expect(apiUrl('/api/bins')).toBe('https://hooks.example.com/api/bins');
    expect(streamUrl('abc', 7)).toBe('https://hooks.example.com/api/bins/abc/stream?lastEventId=7');
  });

  it('stays relative when unset', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    expect(streamUrl('abc')).toBe('/api/bins/abc/stream');
  });
});
