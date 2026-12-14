// Why: full-stack browser end-to-end test clicking through every Hooksmith workflow against real Express + MongoDB + SSE.
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { promisify } from 'node:util';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { findChromeBinary, launchBrowser } from './cdp.mjs';

const execFileAsync = promisify(execFile);
const DIST_DIR = resolve('frontend/dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startStaticAndProxyServer(apiBaseUrl) {
  const target = new URL(apiBaseUrl);
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/api') || req.url.startsWith('/hook')) {
      const upstream = http.request(
        {
          hostname: target.hostname,
          port: target.port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: target.host },
        },
        (upRes) => {
          res.writeHead(upRes.statusCode ?? 502, upRes.headers);
          upRes.pipe(res);
        },
      );
      upstream.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
      return;
    }

    const urlPath = (req.url ?? '/').split('?')[0];
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const candidate = resolve(DIST_DIR, rel);
    const filePath =
      candidate.startsWith(DIST_DIR) && existsSync(candidate)
        ? candidate
        : join(DIST_DIR, 'index.html');
    const body = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] ?? 'application/octet-stream' });
    res.end(body);
  });
  return new Promise((resolveListen) =>
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveListen({ server, url: `http://127.0.0.1:${addr.port}` });
    }),
  );
}

describe('Hooksmith real Chrome end-to-end suite', { timeout: 60_000 }, () => {
  let mongod;
  let apiServer;
  let uiServer;
  let echoServer;
  let echoPort;
  let uiUrl;
  let worker;
  let scheduler;
  let browser;
  let dbMod;
  let holdMod;
  let streamMod;

  before(async () => {
    if (!existsSync(join(DIST_DIR, 'index.html'))) {
      throw new Error('frontend/dist missing — run `npm run build -w frontend` first.');
    }
    if (!findChromeBinary()) {
      throw new Error('Chrome binary missing for E2E suite.');
    }

    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.ALLOW_PRIVATE_TARGETS = 'true';

    dbMod = await import('../backend/src/config/db.js');
    const { createApp } = await import('../backend/src/app.js');
    const { listen } = await import('../backend/src/lib/listen.js');
    const { createWorker } = await import('../backend/src/services/queueService.js');
    const { runAction } = await import('../backend/src/services/actionRunner.js');
    const { startMonitorScheduler } = await import('../backend/src/services/monitorService.js');
    holdMod = await import('../backend/src/services/holdRespondService.js');
    streamMod = await import('../backend/src/services/streamService.js');

    await dbMod.connectDB();
    apiServer = await listen(createApp(), 0);
    const apiPort = apiServer.address().port;
    const apiUrl = `http://127.0.0.1:${apiPort}`;

    worker = createWorker({ execute: runAction });
    scheduler = startMonitorScheduler();
    const ui = await startStaticAndProxyServer(apiUrl);
    uiServer = ui.server;
    uiUrl = ui.url;

    // Local echo target for testing live HTTP Replay inside Chrome.
    echoServer = http.createServer((req, res) => {
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ replayed: true, path: req.url }));
    });
    await new Promise((r) => echoServer.listen(0, '127.0.0.1', r));
    echoPort = echoServer.address().port;

    browser = await launchBrowser({ width: 1440, height: 900 });
  });

  after(async () => {
    await browser?.close();
    holdMod?.holdRegistry?.closeAll();
    streamMod?.closeAllStreams();
    await worker?.stop();
    await scheduler?.stop();
    await new Promise((r) => (uiServer ? uiServer.close(r) : r()));
    await new Promise((r) => (echoServer ? echoServer.close(r) : r()));
    await new Promise((r) => (apiServer ? apiServer.close(r) : r()));
    await dbMod?.disconnectDB();
    await mongod?.stop();
  });

  it('walks through landing, guided tour, live SSE webhooks, inspector, diff, response chaos, rules, monitors, share, and theme toggle', async () => {
    const recordDir =
      process.env.RECORD_DEMO === '1' ? await mkdtemp(join(tmpdir(), 'hs-rec-')) : null;
    let frameNum = 0;
    const snap = async (repeats = 6) => {
      if (!recordDir) return;
      const firstPath = join(recordDir, `frame_${String(++frameNum).padStart(4, '0')}.png`);
      await browser.screenshot(firstPath);
      const data = await readFile(firstPath);
      const { writeFile } = await import('node:fs/promises');
      for (let i = 1; i < repeats; i += 1) {
        await writeFile(join(recordDir, `frame_${String(++frameNum).padStart(4, '0')}.png`), data);
      }
    };

    // The tour highlight slides (200ms) and the page smooth-scrolls to each target, so a frame
    // taken as soon as "Step N" appears catches the box mid-move. Wait until the box is exactly
    // where FeatureTour's computeLayout puts it for the target's final rect (6px pad, clamped 4px
    // inside the viewport).
    const TOUR_TARGETS = [
      'hook-url',
      'send-test',
      'inbox-list',
      'inspector',
      'config-response',
      'config-automate',
    ];
    const waitTourSettled = (step) =>
      browser.waitFor(`
        const hl = document.querySelector('[data-testid="tour-highlight"]');
        const t = document.querySelector('[data-tour="${TOUR_TARGETS[step - 1]}"]');
        if (!hl || !t) return true;
        const a = hl.getBoundingClientRect();
        const r = t.getBoundingClientRect();
        const top = Math.max(4, r.top - 6);
        const left = Math.max(4, r.left - 6);
        const want = {
          top,
          left,
          width: Math.min(innerWidth - left - 4, r.width + 12),
          height: Math.min(innerHeight - top - 4, r.height + 12),
        };
        return ['top', 'left', 'width', 'height'].every((k) => Math.abs(a[k] - want[k]) < 1.5);
      `);

    // README stills show the UI, not notifications: dismiss every toast, then capture.
    const still = async (path) => {
      await browser.waitFor(`
        const open = [...document.querySelectorAll('[aria-live="polite"] button[aria-label="Dismiss"]')];
        open.forEach((b) => b.click());
        return open.length === 0;
      `);
      await browser.screenshot(path);
    };

    try {
      // 1. Landing -> How it works -> back to the create form -> Create playground
      await browser.goto(uiUrl);
      await browser.waitForText('A webhook inbox for API developers');
      await new Promise((r) => setTimeout(r, 700));
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-landing.png');
      }
      await snap(10);

      await browser.clickByText('header nav a', 'How it works');
      await browser.waitForText('Your first webhook bin in 2 minutes');
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-how-it-works.png');
      }
      await snap(8);

      await browser.goto(`${uiUrl}#start`);
      await browser.typeInto('input[placeholder="my-stripe-test"]', 'e2e-demo');
      await snap(5);
      await browser.clickByText('form button', 'Create playground');

      // 2. Bin workspace + SSE Live + Interactive Guided Tour
      await browser.waitForText('Send your first request');
      await browser.waitForText('Live');
      await snap(8);

      await browser.clickByText('button', 'Start guided tour');
      await browser.waitForText('Step 1 of 6');
      await waitTourSettled(1);
      await snap(8);

      await browser.clickByText('[role="dialog"] button', 'Next');
      await browser.waitForText('Step 2 of 6');
      await browser.clickByText('[role="dialog"] button', 'Send sample Stripe hit');
      await browser.waitForText('payment_intent.succeeded');
      await waitTourSettled(2);
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-tour.png');
      }
      await snap(8);

      for (let step = 3; step <= 6; step += 1) {
        await browser.clickByText('[role="dialog"] button', 'Next');
        await browser.waitForText(`Step ${step} of 6`);
        await waitTourSettled(step);
        await snap(5);
      }
      await browser.clickByText('[role="dialog"] button', 'Done');
      await browser.waitFor(`return !document.querySelector('[aria-label="Guided tour"]');`);

      // 3. Fire a real webhook externally over HTTP -> arrives live over SSE with GitHub event pill
      const hookRes = await fetch(`${uiUrl}/hook/e2e-demo/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-github-event': 'push' },
        body: JSON.stringify({ ref: 'refs/heads/main', commits: [{ id: 'a1b2c3' }] }),
      });
      assert.equal(hookRes.status, 200);
      await browser.waitForText('/events');
      await browser.clickByText('[aria-label="Captured requests"] button', '/events');
      await browser.waitForText('refs/heads/main');
      await browser.waitForText('push');
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-workspace.png');
      }
      await snap(8);

      // 4. Switch inspector tabs & Replay live to echo server
      await browser.clickByText('[role="tab"]', 'Headers');
      await browser.waitForText('x-github-event');
      await browser.clickByText('[role="tab"]', 'Replay');
      await browser.typeInto('input[placeholder*="http"]', `http://127.0.0.1:${echoPort}/replayed`);
      await browser.clickByText('article button[type="submit"]', 'Replay');
      await browser.waitForText('replayed');
      await snap(7);

      // 5. Compare two requests via Diff sheet
      await browser.waitFor(`
        const sel = [...document.querySelectorAll('select')].find((s) => s.options?.[0]?.textContent?.includes('Compare'));
        if (!sel || sel.options.length < 2) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        setter.call(sel, sel.options[1].value);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      `);
      await browser.waitForText('Compare #1');
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-compare.png');
      }
      await snap(7);
      await browser.clickByText('[role="dialog"] button', 'Close');

      // 6. Configure Response 201 + verify real HTTP answer on next webhook
      await browser.clickByText('nav[aria-label="Your bins"] button', 'Response');
      await browser.waitForText('What every request to this bin gets back');
      await browser.typeInto('[role="dialog"] input[inputmode="numeric"]', '201');
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-response-modal.png');
      }
      await snap(6);
      await browser.clickByText('[role="dialog"] button[type="submit"]', 'Save');
      await browser.waitFor(`return !document.querySelector('[role="dialog"]');`);

      const customRes = await fetch(`${uiUrl}/hook/e2e-demo/created`, {
        method: 'POST',
        body: '{}',
      });
      assert.equal(customRes.status, 201);
      await browser.waitForText('→ 201');
      await snap(6);

      // 7. Click through Rules, Monitors, Privacy, Share & Light theme
      await browser.clickByText('nav[aria-label="Your bins"] button', 'Rules');
      await browser.waitForText('Automation rules & queue');
      if (process.env.CAPTURE_STILLS === '1') {
        await still('docs/screenshots/app/dark-rules-sheet.png');
      }
      await snap(6);
      await browser.clickByText('[role="dialog"] button', 'Close');

      await browser.clickByText('nav[aria-label="Your bins"] button', 'Monitors');
      await browser.waitForText('Endpoint monitors');
      await snap(6);
      await browser.clickByText('[role="dialog"] button', 'Close');

      await browser.clickByText('nav[aria-label="Your bins"] button', 'Privacy');
      await browser.waitForText('Retention & privacy');
      await browser.clickByText('[role="dialog"] button', 'Close');

      await browser.clickByText('nav[aria-label="Your bins"] button', 'Share');
      await browser.waitForText('Share this bin');
      await browser.clickByText('[role="dialog"] button', 'Close');

      await browser.clickByText('header button', 'theme');
      await snap(6);

      if (process.env.CAPTURE_STILLS === '1') {
        // Mobile dark workspace + mobile light landing captures
        await browser.clickByText('header button', 'theme');
        await browser.setViewport(390, 844, true);
        await browser.waitForText('e2e-demo');
        await still('docs/screenshots/app/dark-workspace-mobile.png');
        await browser.goto(uiUrl);
        await browser.waitForText('A webhook inbox for API developers');
        await browser.clickByText('header button', 'theme');
        await new Promise((r) => setTimeout(r, 700));
        await still('docs/screenshots/app/light-landing-phone.png');
        await browser.setViewport(1440, 900, false);
      }

      if (recordDir) {
        const outGif = resolve('docs/screenshots/app/hooksmith-demo.gif');
        await execFileAsync('ffmpeg', [
          '-y',
          '-framerate',
          '5',
          '-i',
          join(recordDir, 'frame_%04d.png'),
          '-vf',
          'scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3',
          outGif,
        ]);
      }

      assert.deepEqual(browser.consoleErrors, []);
      assert.deepEqual(browser.pageErrors, []);
    } finally {
      if (recordDir) await rm(recordDir, { recursive: true, force: true }).catch(() => {});
    }
  });
});
