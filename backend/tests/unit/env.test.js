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

  describe('TRUST_PROXY (number of proxy hops in front of the app)', () => {
    const hops = (v) => parseEnv({ ...base, TRUST_PROXY: v }).TRUST_PROXY;

    it('defaults to 0 (never trust X-Forwarded-For without a proxy)', () => {
      expect(parseEnv(base).TRUST_PROXY).toBe(0);
      expect(parseEnv({ ...base, NODE_ENV: 'production' }).TRUST_PROXY).toBe(0);
    });

    it('takes a hop count (Render: Cloudflare + its load balancer + one more = 3)', () => {
      expect(hops('3')).toBe(3);
      expect(hops('0')).toBe(0);
    });

    it('keeps "true"/"false" as 1/0 for single-proxy setups', () => {
      expect(hops('true')).toBe(1);
      expect(hops('false')).toBe(0);
    });

    it('rejects words, negatives, fractions and absurd counts with the key named', () => {
      for (const bad of ['yes', '-1', '1.5', '11']) expect(() => hops(bad)).toThrow(/TRUST_PROXY/);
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

  describe('abuse limits', () => {
    it('are on by default outside tests', () => {
      expect(parseEnv(base)).toMatchObject({
        RATE_LIMIT_HOOK_PER_MIN: 120,
        RATE_LIMIT_API_PER_MIN: 300,
        BIN_CREATE_PER_DAY: 20,
        BLOCKED_IPS: [],
      });
    });

    it('are off by default under NODE_ENV=test, but can still be set', () => {
      const env = parseEnv({ ...base, NODE_ENV: 'test', BIN_CREATE_PER_DAY: '5' });
      expect(env.RATE_LIMIT_HOOK_PER_MIN).toBe(0);
      expect(env.RATE_LIMIT_API_PER_MIN).toBe(0);
      expect(env.BIN_CREATE_PER_DAY).toBe(5);
    });

    it('accept 0 to turn a limit off and refuse negatives', () => {
      expect(parseEnv({ ...base, RATE_LIMIT_API_PER_MIN: '0' }).RATE_LIMIT_API_PER_MIN).toBe(0);
      expect(() => parseEnv({ ...base, RATE_LIMIT_HOOK_PER_MIN: '-1' })).toThrow(
        /RATE_LIMIT_HOOK_PER_MIN/,
      );
    });

    it('parse BLOCKED_IPS as a trimmed, normalised list of IPs', () => {
      const env = parseEnv({ ...base, BLOCKED_IPS: ' 203.0.113.9, ::ffff:10.0.0.1 ,2001:DB8::1,' });
      expect(env.BLOCKED_IPS).toEqual(['203.0.113.9', '10.0.0.1', '2001:db8::1']);
    });

    it('refuse BLOCKED_IPS entries that are not IPs (no CIDR, no hostnames)', () => {
      expect(() => parseEnv({ ...base, BLOCKED_IPS: '10.0.0.0/8' })).toThrow(/BLOCKED_IPS/);
      expect(() => parseEnv({ ...base, BLOCKED_IPS: 'evil.example' })).toThrow(/BLOCKED_IPS/);
    });
  });
});
