#!/usr/bin/env node
// Why: CLI entry point for `hooksmith listen`, parsing flags and streaming bin traffic from SSE.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatForwardLine, forwardRequest } from './src/forwarder.js';
import { connectSse, FatalSseError } from './src/sseClient.js';

const DEFAULT_SERVER = 'http://localhost:5000';
const SLUG_RE = /^[a-zA-Z0-9_-]{3,64}$/;

export const USAGE = `Usage:
  hooksmith listen <slug> --forward <target> [options]

Options:
  --forward, -f <url|port>   Local target URL (e.g. http://localhost:3000 or :3000)
  --server, -s <url>         Hooksmith server base URL (default: ${DEFAULT_SERVER} or HOOKSMITH_SERVER)
  --path-prefix, -p <prefix> Prefix prepended before the captured request path (e.g. /api)
  --help, -h                 Show this help message
`;

/**
 * Accepts full http(s) URLs as well as shorthand `:3000` or `3000` for localhost ports.
 */
export function normalizeForwardTarget(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new Error('Missing required --forward target');
  }
  const trimmed = raw.trim();
  const portMatch = /^:?(\d{1,5})$/.exec(trimmed);
  const candidate = portMatch ? `http://localhost:${portMatch[1]}` : trimmed;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid --forward URL: ${raw}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`--forward URL must use http or https: ${raw}`);
  }
  if (portMatch) {
    const port = Number(portMatch[1]);
    if (port < 1 || port > 65535) {
      throw new Error(`Invalid port in --forward target: ${raw}`);
    }
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function normalizeServerUrl(raw) {
  const value = (raw || '').trim();
  if (!value) throw new Error('Invalid --server URL');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid --server URL: ${raw}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`--server URL must use http or https: ${raw}`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function normalizePathPrefix(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '/') return '';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, '');
}

/**
 * Parses CLI argv (`process.argv.slice(2)`) for `hooksmith listen <slug> ...`.
 */
export function parseCliArgs(argv, env = process.env) {
  const tokens = [...argv];
  if (tokens.includes('--help') || tokens.includes('-h')) {
    return { help: true };
  }

  const command = tokens.shift();
  if (command !== 'listen') {
    throw new Error(command ? `Unknown command: ${command}` : 'Missing command (expected: listen)');
  }

  let slug = null;
  let forwardRaw = null;
  let serverRaw = env.HOOKSMITH_SERVER || DEFAULT_SERVER;
  let pathPrefixRaw = '';

  const readFlagValue = (flag, inlineValue, idx) => {
    if (inlineValue !== undefined) return { value: inlineValue, nextIdx: idx };
    const next = tokens[idx + 1];
    if (next === undefined || next.startsWith('-')) {
      throw new Error(`Missing value for ${flag}`);
    }
    return { value: next, nextIdx: idx + 1 };
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.startsWith('-')) {
      const eqIdx = tok.indexOf('=');
      const flag = eqIdx === -1 ? tok : tok.slice(0, eqIdx);
      const inline = eqIdx === -1 ? undefined : tok.slice(eqIdx + 1);
      if (flag === '--forward' || flag === '-f') {
        const res = readFlagValue(flag, inline, i);
        forwardRaw = res.value;
        i = res.nextIdx;
      } else if (flag === '--server' || flag === '-s') {
        const res = readFlagValue(flag, inline, i);
        serverRaw = res.value;
        i = res.nextIdx;
      } else if (flag === '--path-prefix' || flag === '-p') {
        const res = readFlagValue(flag, inline, i);
        pathPrefixRaw = res.value;
        i = res.nextIdx;
      } else {
        throw new Error(`Unknown option: ${flag}`);
      }
    } else if (!slug) {
      slug = tok;
    } else {
      throw new Error(`Unexpected positional argument: ${tok}`);
    }
  }

  if (!slug) {
    throw new Error('Missing bin <slug>');
  }
  if (!SLUG_RE.test(slug)) {
    throw new Error(`Invalid bin slug: ${slug}`);
  }

  return {
    help: false,
    command: 'listen',
    slug,
    forward: normalizeForwardTarget(forwardRaw),
    server: normalizeServerUrl(serverRaw),
    pathPrefix: normalizePathPrefix(pathPrefixRaw),
  };
}

export function buildStreamUrl(server, slug) {
  return `${server}/api/bins/${encodeURIComponent(slug)}/stream`;
}

/**
 * Runs the `listen` loop until `signal` aborts or the bin returns a fatal HTTP error.
 */
export async function runListen(options, deps = {}) {
  const {
    fetchImpl = fetch,
    forwardFetchImpl = fetchImpl,
    signal,
    stdout = process.stdout,
    stderr = process.stderr,
    onResult,
    sleepImpl,
    timeoutMs,
  } = deps;

  const streamUrl = buildStreamUrl(options.server, options.slug);
  let pendingForward = Promise.resolve();

  const handleCaptured = (captured) => {
    pendingForward = pendingForward
      .then(async () => {
        if (signal?.aborted) return;
        const result = await forwardRequest(captured, {
          forward: options.forward,
          pathPrefix: options.pathPrefix,
          timeoutMs,
          fetchImpl: forwardFetchImpl,
          signal,
        });
        if (onResult) {
          onResult(result, captured);
        } else if (result.ok) {
          stdout.write(`${formatForwardLine(result)}\n`);
        } else {
          stderr.write(`${formatForwardLine(result)}\n`);
        }
      })
      .catch((err) => {
        stderr.write(`Forward error: ${err.message}\n`);
      });
  };

  try {
    await connectSse({
      url: streamUrl,
      fetchImpl,
      signal,
      sleepImpl,
      onOpen: ({ lastEventId }) => {
        const suffix = lastEventId ? ` (resumed from #${lastEventId})` : '';
        stdout.write(
          `Listening to ${options.server}/hook/${options.slug} -> ${options.forward}${options.pathPrefix}${suffix}\n`,
        );
      },
      onReconnect: ({ attempt, delayMs }) => {
        stderr.write(`SSE disconnected; reconnecting in ${delayMs}ms (attempt ${attempt})...\n`);
      },
      onError: (err) => {
        stderr.write(`Stream error: ${err.message}\n`);
      },
      onEvent: (evt) => {
        if (evt.event !== 'request') return;
        let captured;
        try {
          captured = JSON.parse(evt.data);
        } catch {
          stderr.write('Skipping malformed request event payload\n');
          return;
        }
        handleCaptured(captured);
      },
    });
  } finally {
    await pendingForward;
  }
}

async function main() {
  let options;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n\n${USAGE}`);
    process.exitCode = 1;
    return;
  }

  if (options.help) {
    process.stdout.write(USAGE);
    return;
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  try {
    await runListen(options, { signal: controller.signal });
  } catch (err) {
    if (err instanceof FatalSseError && err.status === 404) {
      process.stderr.write(`Bin "${options.slug}" not found or expired on ${options.server}\n`);
    } else {
      process.stderr.write(`Fatal error: ${err.message}\n`);
    }
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

const isMain =
  Boolean(process.argv[1]) && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;

if (isMain) {
  await main();
}
