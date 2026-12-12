// Why: one regression test per finding of the M13 security review (docs/BUGS.md, "M13 security
// review"). Each test was written failing first, against the code as the reviewer found it.
import http from 'node:http';
import request from 'supertest';
import { describe, it, expect, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { Job } from '../../src/models/Job.js';
import { openStream } from '../../src/services/streamService.js';
import { runAction } from '../../src/services/actionRunner.js';
import { HOP_HEADER, MAX_RULE_HOPS } from '../../src/lib/headers.js';
import { render } from '../../src/lib/templating.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

const forwardRule = (targetUrl) => ({
  name: 'Forward',
  conditions: [{ path: 'method', op: 'exists' }],
  actions: [{ type: 'forward', targetUrl }],
});

describe('finding 1: hook limiter keys are bounded', () => {
  it('a flood of huge random slugs does not store huge keys', async () => {
    const app = createApp({ limits: { hookPerMin: 5 } });
    const [hookLimit] = app.locals.hookLimiters;
    for (let i = 0; i < 50; i += 1) {
      await request(app).post(`/hook/${'x'.repeat(4000)}${i}`);
    }
    expect(hookLimit.size()).toBeLessThanOrEqual(1);
  });

  it('one IP has a total budget across all bins (10x the per-bin limit)', async () => {
    const app = createApp({ limits: { hookPerMin: 1 } });
    const codes = [];
    for (let i = 0; i < 12; i += 1) {
      codes.push((await request(app).get(`/hook/no-such-bin-${i}`)).status);
    }
    expect(codes.slice(0, 10).every((c) => c === 404)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('finding 3: the bin-creation limit has no path-spelling bypass', () => {
  it.each(['/api/bins/', '/api/BINS', '/api/Bins/'])('%s counts too', async (path) => {
    const app = createApp({ limits: { binCreatePerDay: 1 } });
    expect((await request(app).post('/api/bins')).status).toBe(201);
    expect((await request(app).post(path)).status).toBe(429);
  });
});

describe('finding 4: the hook limiter has no percent-encoding bypass', () => {
  it('/hook/%61bc counts against the same window as /hook/abc', async () => {
    await createTestBin({ alias: 'abc' });
    const app = createApp({ limits: { hookPerMin: 1 } });
    expect((await request(app).post('/hook/abc')).status).toBe(200);
    expect((await request(app).post('/hook/%61bc')).status).toBe(429);
    expect((await request(app).post('/hook/a%62C')).status).toBe(429);
    expect(await CapturedRequest.countDocuments({ binSlug: 'abc' })).toBe(1);
  });
});

describe('finding 2: live streams are capped per IP and respect backpressure', () => {
  it('the stream after the cap gets 429; closing one frees a slot', async () => {
    const { slug } = await createTestBin();
    const app = createApp({ limits: { streamsPerIp: 2 } });
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    const open = () =>
      new Promise((resolve) => {
        const req = http.get(`http://127.0.0.1:${port}/api/bins/${slug}/stream`, (res) =>
          resolve({ status: res.statusCode, close: () => req.destroy() }),
        );
      });
    try {
      const a = await open();
      const b = await open();
      const c = await open();
      expect([a.status, b.status, c.status]).toEqual([200, 200, 429]);
      a.close();
      await new Promise((r) => setTimeout(r, 50));
      const d = await open();
      expect(d.status).toBe(200);
      b.close();
      d.close();
    } finally {
      await new Promise((r) => server.close(r));
    }
  });

  it('replay waits for the client to drain before writing the next batch', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 250);
    let release;
    const sink = {
      write: jest.fn(() => false), // the socket buffer is always "full"
      drain: jest.fn(() => new Promise((r) => (release = r))),
      end: jest.fn(),
    };
    const stream = openStream(slug, sink, { lastEventId: 0, heartbeatMs: 60_000 });
    await new Promise((r) => setTimeout(r, 100));
    const replayed = () => sink.write.mock.calls.filter(([t]) => t.startsWith('id:')).length;
    // One batch (100) is written, then it waits; nothing else is buffered.
    expect(replayed()).toBe(100);
    release();
    await new Promise((r) => setTimeout(r, 100));
    expect(replayed()).toBe(200);
    stream.close();
    release();
    await stream.ready;
  });
});

describe('finding 5: rule actions cannot loop through Hooksmith', () => {
  it('refuses a forward or http_request target on this server under /hook/', async () => {
    const { slug, manageToken } = await createTestBin();
    for (const url of [
      `${env.PUBLIC_BASE_URL}/hook/${slug}`,
      `${env.PUBLIC_BASE_URL.toUpperCase()}/HOOK/other`,
      `${env.PUBLIC_BASE_URL}/hook/%61bc`,
    ]) {
      const res = await request(createApp({}))
        .post(`/api/bins/${slug}/rules`)
        .set('X-Manage-Token', manageToken)
        .send(forwardRule(url));
      expect({ url, status: res.status }).toEqual({ url, status: 400 });
    }
  });

  it('stops chained actions after MAX_RULE_HOPS hops (e.g. through another domain)', async () => {
    const { slug, manageToken } = await createTestBin();
    const app = createApp({});
    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send(forwardRule('http://127.0.0.1:1/'));
    await request(app)
      .post(`/hook/${slug}`)
      .set(HOP_HEADER, String(MAX_RULE_HOPS - 1));
    expect(await Job.countDocuments({ binSlug: slug })).toBe(1);
    await request(app).post(`/hook/${slug}`).set(HOP_HEADER, String(MAX_RULE_HOPS));
    await request(app).post(`/hook/${slug}`).set(HOP_HEADER, 'garbage');
    expect(await Job.countDocuments({ binSlug: slug })).toBe(1);
    // A hit with no hop header (a real sender) still runs the rule.
    await request(app).post(`/hook/${slug}`);
    expect(await Job.countDocuments({ binSlug: slug })).toBe(2);
  });

  it('every outbound rule action carries the next hop count', async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
      seen.push(req.headers[HOP_HEADER]);
      res.end('ok');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const target = `http://127.0.0.1:${server.address().port}/`;
    try {
      const { slug } = await createTestBin();
      await captureMany(slug, 1);
      const captured = await CapturedRequest.findOne({ binSlug: slug });
      await CapturedRequest.updateOne(
        { _id: captured._id },
        { $set: { [`headers.${HOP_HEADER}`]: '1' } },
      );
      const job = (action) => ({ binSlug: slug, requestId: captured._id, ruleId: 'r', action });
      await runAction(job({ type: 'forward', targetUrl: target }));
      await runAction(job({ type: 'http_request', url: target, method: 'POST', headers: [] }));
      await runAction(
        job({ type: 'notify', provider: 'generic', webhookUrl: target, message: 'm' }),
      );
      expect(seen).toEqual(['2', '2', '2']);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

describe('finding 6: values put into URL templates cannot change the host', () => {
  it('URL-encodes request values, keeps a leading {{vars.x}} as is, and requires a fixed host', async () => {
    const { slug, manageToken } = await createTestBin();
    const app = createApp({});
    // The schema requires a fixed host: no templates in the authority and {{vars.*}} only at start
    // followed by /, ?, # or end.
    for (const url of [
      '{{request.body.url}}/x',
      'https://api.x.com{{request.query.p}}',
      '{{vars.base}}{{request.query.p}}',
    ]) {
      const bad = await request(app)
        .post(`/api/bins/${slug}/rules`)
        .set('X-Manage-Token', manageToken)
        .send({
          name: 'x',
          conditions: [{ path: 'method', op: 'exists' }],
          actions: [{ type: 'http_request', url }],
        });
      expect({ url, status: bad.status }).toEqual({ url, status: 400 });
    }

    const { renderUrl } = await import('../../src/services/actionRunner.js');
    const ctx = { request: { query: { p: '.evil.com/' } }, vars: { base: 'https://api.x.com' } };
    expect(renderUrl('https://api.x.com{{request.query.p}}', ctx)).toBe('');
    expect(renderUrl('{{vars.base}}{{request.query.p}}', ctx)).toBe('');
    expect(renderUrl('{{vars.base}}/v1?q={{request.query.p}}', ctx)).toBe(
      'https://api.x.com/v1?q=.evil.com%2F',
    );
    // Plain bodies are not encoded.
    expect(render('{{request.query.p}}', ctx)).toBe('.evil.com/');
  });
});

describe('bins with only a shared Bin model still clean up', () => {
  it('sanity: the test DB is empty between tests', async () => {
    expect(await Bin.countDocuments()).toBe(0);
  });
});
