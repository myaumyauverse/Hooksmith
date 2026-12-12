import { describe, it, expect } from '@jest/globals';
import { parseEnv } from '../../src/config/env.js';

const base = { MONGODB_URI: 'mongodb://127.0.0.1:27017/hooksmith' };

describe('parseEnv', () => {
  it('accepts a minimal config and fills defaults', () => {
    const env = parseEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      LOG_LEVEL: 'info',
      BODY_LIMIT_BYTES: 1048576,
      MAX_HELD_CONNECTIONS: 200,
      MAX_HELD_CONNECTIONS_PER_BIN: 20,
      MAX_REQUESTS_CEILING: 5000,
      SSE_HEARTBEAT_MS: 25000,
    });
  });

  it('coerces numeric strings', () => {
    expect(parseEnv({ ...base, PORT: '8080' }).PORT).toBe(8080);
  });

  it('accepts mongodb+srv URIs', () => {
    const uri = 'mongodb+srv://user:pass@cluster0.example.net/hooksmith';
    expect(parseEnv({ MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });

  it('treats empty strings as unset so defaults apply', () => {
    expect(parseEnv({ ...base, PORT: '' }).PORT).toBe(5000);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseEnv(base))).toBe(true);
  });

  describe('fails fast with the offending key named', () => {
    it.each([
      ['missing MONGODB_URI', {}, 'MONGODB_URI'],
      ['non-mongo URI', { MONGODB_URI: 'postgres://x/y' }, 'MONGODB_URI'],
      ['non-numeric PORT', { ...base, PORT: 'abc' }, 'PORT'],
      ['PORT out of range', { ...base, PORT: '70000' }, 'PORT'],
      ['unknown NODE_ENV', { ...base, NODE_ENV: 'staging' }, 'NODE_ENV'],
      ['invalid CORS_ORIGIN', { ...base, CORS_ORIGIN: 'not a url' }, 'CORS_ORIGIN'],
      ['non-boolean flag', { ...base, ALLOW_PRIVATE_TARGETS: 'yes' }, 'ALLOW_PRIVATE_TARGETS'],
    ])('%s', (_label, source, key) => {
      expect(() => parseEnv(source)).toThrow(/Invalid environment configuration/);
      expect(() => parseEnv(source)).toThrow(new RegExp(`- ${key}:`));
    });

    it('reports every problem at once, not just the first', () => {
      expect(() => parseEnv({ PORT: 'abc' })).toThrow(/PORT[\s\S]*MONGODB_URI/);
    });
  });

  describe('ALLOW_PRIVATE_TARGETS', () => {
    it('parses "false" as false (not truthy like z.coerce.boolean would)', () => {
      expect(parseEnv({ ...base, ALLOW_PRIVATE_TARGETS: 'false' }).ALLOW_PRIVATE_TARGETS).toBe(
        false,
      );
    });

    it('parses "true" as true', () => {
      expect(parseEnv({ ...base, ALLOW_PRIVATE_TARGETS: 'true' }).ALLOW_PRIVATE_TARGETS).toBe(true);
    });

    it('defaults to true outside production (replaying to localhost is the core dev use case)', () => {
      expect(parseEnv(base).ALLOW_PRIVATE_TARGETS).toBe(true);
      expect(parseEnv({ ...base, NODE_ENV: 'test' }).ALLOW_PRIVATE_TARGETS).toBe(true);
    });

    it('defaults to false in production (blocks SSRF)', () => {
      expect(parseEnv({ ...base, NODE_ENV: 'production' }).ALLOW_PRIVATE_TARGETS).toBe(false);
    });

    it('can be explicitly enabled in production', () => {
      const env = parseEnv({ ...base, NODE_ENV: 'production', ALLOW_PRIVATE_TARGETS: 'true' });
      expect(env.ALLOW_PRIVATE_TARGETS).toBe(true);
    });
  });

  describe('TRUST_PROXY', () => {
    it('defaults to false (never trust X-Forwarded-For without a proxy)', () => {
      expect(parseEnv(base).TRUST_PROXY).toBe(false);
      expect(parseEnv({ ...base, NODE_ENV: 'production' }).TRUST_PROXY).toBe(false);
    });

    it('parses "true" and "false" as words', () => {
      expect(parseEnv({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
      expect(parseEnv({ ...base, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    });

    it('rejects anything else with the key named', () => {
      expect(() => parseEnv({ ...base, TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
    });
  });

  describe('PUBLIC_BASE_URL', () => {
    it('defaults to localhost', () => {
      expect(parseEnv(base).PUBLIC_BASE_URL).toBe('http://localhost:5000');
    });

    it("falls back to Render's RENDER_EXTERNAL_URL when hosted there", () => {
      const env = parseEnv({ ...base, RENDER_EXTERNAL_URL: 'https://hooksmith-api.onrender.com' });
      expect(env.PUBLIC_BASE_URL).toBe('https://hooksmith-api.onrender.com');
    });

    it('an explicit PUBLIC_BASE_URL wins over the Render URL', () => {
      const env = parseEnv({
        ...base,
        PUBLIC_BASE_URL: 'https://hooks.example.com',
        RENDER_EXTERNAL_URL: 'https://hooksmith-api.onrender.com',
      });
      expect(env.PUBLIC_BASE_URL).toBe('https://hooks.example.com');
    });
  });
});
