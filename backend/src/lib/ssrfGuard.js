// Why: replay (and later rule actions and monitors) makes the server send HTTP to a URL a user typed.
// Without a check, anyone could aim it at 127.0.0.1, the private network or the cloud metadata
// address (169.254.169.254) and read the answers. This module decides whether a URL is a safe target:
// http/https only, no credentials, and every address the hostname resolves to must be public.
// safeFetch calls it before the first request and again for every redirect hop.
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const MAX_URL_LENGTH = 2048;

const blocked = (code, message) => ({ ok: false, code, message });

// Dotted IPv4 string -> 32-bit unsigned number, or null.
function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (p === '' || !Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

const cidr4 = (base, bits) => {
  const start = ipv4ToInt(base);
  const size = 2 ** (32 - bits);
  return (n) => n >= start && n < start + size;
};

// Ranges that are not on the public internet. 169.254/16 includes the cloud metadata address.
const PRIVATE_V4 = [
  cidr4('0.0.0.0', 8), // "this network"; 0.0.0.0 reaches localhost on Linux
  cidr4('10.0.0.0', 8),
  cidr4('100.64.0.0', 10), // carrier-grade NAT
  cidr4('127.0.0.0', 8),
  cidr4('169.254.0.0', 16), // link-local + metadata
  cidr4('172.16.0.0', 12),
  cidr4('192.0.0.0', 24), // IETF protocol assignments
  cidr4('192.168.0.0', 16),
  cidr4('198.18.0.0', 15), // benchmarking
  cidr4('224.0.0.0', 4), // multicast
  cidr4('240.0.0.0', 4), // reserved + broadcast
];

function isPrivateV4(ip) {
  const n = ipv4ToInt(ip);
  return n === null || PRIVATE_V4.some((inRange) => inRange(n));
}

// IPv6 string -> array of 8 numbers (16-bit groups), or null. Handles "::" and a dotted IPv4 tail.
function parseIPv6(input) {
  let ip = input.split('%')[0]; // drop a zone id such as fe80::1%eth0
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const n = ipv4ToInt(tail);
    if (n === null) return null;
    ip = `${ip.slice(0, lastColon + 1)}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`;
  }
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const toGroups = (s) => (s === '' ? [] : s.split(':').map((g) => parseInt(g, 16)));
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill(0), ...rest];
  return groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

const embeddedV4 = (g) => `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;

function isPrivateV6(ip) {
  const g = parseIPv6(ip);
  if (!g) return true;
  const firstSixZero = g.slice(0, 6).every((x) => x === 0);
  if (firstSixZero && g[6] === 0 && g[7] <= 1) return true; // :: and ::1
  // ::ffff:a.b.c.d (IPv4-mapped), ::a.b.c.d (IPv4-compatible) and 64:ff9b::/96 (NAT64) carry an
  // IPv4 address inside; judge that address, or ::ffff:127.0.0.1 would slip through.
  const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0);
  if (mapped || firstSixZero || nat64) return isPrivateV4(embeddedV4(g));
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

/** True when the IP literal is loopback, private, link-local, metadata, reserved or not an IP. */
export function isPrivateAddress(ip) {
  const family = isIP(ip.split('%')[0]);
  if (family === 4) return isPrivateV4(ip);
  if (family === 6) return isPrivateV6(ip);
  return true;
}

/**
 * Decide whether `rawUrl` may be fetched. Never throws.
 * @returns {Promise<{ ok: true, url: URL, addresses: Array<{ address: string, family: number }>|null }
 *   | { ok: false, code: string, message: string }>}
 */
export async function checkTarget(rawUrl, { allowPrivate = false, lookup = dnsLookup } = {}) {
  const text = rawUrl instanceof URL ? rawUrl.href : rawUrl;
  if (typeof text !== 'string' || text.length > MAX_URL_LENGTH) {
    return blocked('INVALID_URL', 'URL is missing or too long');
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    return blocked('INVALID_URL', 'URL is not valid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return blocked('BLOCKED_TARGET', 'only http and https URLs are allowed');
  }
  if (url.username || url.password) {
    return blocked('BLOCKED_TARGET', 'URLs with credentials are not allowed');
  }
  if (allowPrivate) return { ok: true, url, addresses: null };

  // The URL parser already turned 2130706433, 0x7f.1 and 0177.0.0.1 into 127.0.0.1.
  const host =
    url.hostname.startsWith('[') && url.hostname.endsWith(']')
      ? url.hostname.slice(1, -1)
      : url.hostname;

  let records;
  const literalFamily = isIP(host);
  if (literalFamily) {
    records = [{ address: host, family: literalFamily }];
  } else {
    try {
      const resolved = await lookup(host, { all: true, verbatim: true });
      records = resolved.map((a) => ({
        address: a.address,
        family: a.family || isIP(a.address),
      }));
    } catch {
      return blocked('ENOTFOUND', `could not resolve ${host}`);
    }
    if (records.length === 0) return blocked('ENOTFOUND', `could not resolve ${host}`);
  }
  // Every address must be public: a host with one public and one private record is refused.
  const bad = records.map((r) => r.address).find(isPrivateAddress);
  if (bad) return blocked('BLOCKED_TARGET', `target resolves to a private address (${bad})`);
  return { ok: true, url, addresses: records };
}
