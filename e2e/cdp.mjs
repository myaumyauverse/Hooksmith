// Why: zero-dependency Chrome DevTools Protocol client over Node's built-in WebSocket for real browser E2E tests.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function findChromeBinary() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const cacheDir = join(process.env.HOME ?? '', '.cache', 'chrome-for-testing', 'chrome');
  if (existsSync(cacheDir)) {
    for (const ver of readdirSync(cacheDir)) {
      const candidate = join(cacheDir, ver, 'chrome-linux64', 'chrome');
      if (existsSync(candidate)) return candidate;
    }
  }
  for (const sys of [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]) {
    if (existsSync(sys)) return sys;
  }
  return null;
}

function waitForWsUrl(proc) {
  return new Promise((resolve, reject) => {
    let logs = '';
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for Chrome DevTools URL.\n${logs}`)),
      15_000,
    );
    const onData = (chunk) => {
      logs += chunk.toString();
      const match = logs.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}).\n${logs}`));
    });
  });
}

export async function launchBrowser({ width = 1280, height = 800 } = {}) {
  const binary = findChromeBinary();
  if (!binary) {
    throw new Error('No Chrome/Chromium binary found (set CHROME_PATH or install Chrome).');
  }
  const userDataDir = await mkdtemp(join(tmpdir(), 'hooksmith-e2e-'));
  const proc = spawn(
    binary,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--window-size=${width},${height}`,
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, XDG_CONFIG_HOME: userDataDir, XDG_CACHE_HOME: userDataDir },
    },
  );

  const browserWsUrl = await waitForWsUrl(proc);
  const { port } = new URL(browserWsUrl);
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    proc.kill('SIGKILL');
    throw new Error('Could not find Chrome page target');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(msg.error.message));
      else entry.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params.exceptionDetails?.text ?? 'Uncaught runtime exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const text = msg.params.args?.map((a) => a.value ?? a.description ?? '').join(' ');
      consoleErrors.push(text || 'console.error');
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  async function evalJs(expression) {
    const res = await send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'Eval failed',
      );
    }
    return res.result?.value;
  }

  async function waitFor(fnExpr, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await evalJs(fnExpr);
      if (val) return val;
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for condition: ${fnExpr}`);
  }

  return {
    consoleErrors,
    pageErrors,
    async goto(url) {
      await send('Page.navigate', { url });
      await waitFor(`return document.readyState === 'complete';`);
    },
    evalJs,
    waitFor,
    async waitForText(text, timeoutMs = 8000) {
      const safe = JSON.stringify(String(text).toLowerCase());
      return waitFor(
        `return Boolean(document.body && (document.body.innerText?.toLowerCase().includes(${safe}) || document.body.textContent?.toLowerCase().includes(${safe})));`,
        timeoutMs,
      );
    },
    async clickByText(tagSelector, text, timeoutMs = 8000) {
      const sel = JSON.stringify(tagSelector);
      const needle = JSON.stringify(String(text).toLowerCase());
      return waitFor(
        `
        const els = [...document.querySelectorAll(${sel})];
        const hit = els.find((el) => !el.disabled && el.getClientRects().length > 0 && (el.getAttribute('aria-label')?.toLowerCase().includes(${needle}) || el.textContent?.toLowerCase().includes(${needle})));
        if (!hit) return false;
        hit.click();
        return true;
      `,
        timeoutMs,
      );
    },
    async typeInto(selector, value) {
      const sel = JSON.stringify(selector);
      const val = JSON.stringify(value);
      await waitFor(`
        const el = document.querySelector(${sel});
        if (!el) return false;
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, ${val});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      `);
    },
    async screenshot(filePath) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(filePath, Buffer.from(data, 'base64'));
    },
    async setViewport(w, h, mobile = w < 640) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile,
      });
    },
    async close() {
      try {
        ws.close();
      } catch {
        // Ignore close errors.
      }
      proc.kill('SIGKILL');
      await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
