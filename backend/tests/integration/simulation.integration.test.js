// Why: the catcher's M5 behaviour end to end: custom headers, CORS and preflight, delay, the
// held-connection cap and chaos, all configured through PATCH /api/bins/:slug like the UI does.
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { env } from '../../src/config/env.js';
import { heldConnections } from '../../src/lib/heldConnections.js';
import { useTestDB } from '../helpers/testApp.js';
import { captureMany, createTestBin } from '../helpers/factories.js';
import { Bin } from '../../src/models/Bin.js';

useTestDB();

async function configuredBin(patch) {
  const { slug, manageToken } = await createTestBin();
  await request(app)
    .patch(`/api/bins/${slug}`)
    .set('X-Manage-Token', manageToken)
    .send(patch)
    .expect(200);
  return slug;
}

const latest = (slug) => CapturedRequest.findOne({ binSlug: slug }).sort({ seq: -1 });

describe('custom headers and CORS', () => {
  it('sends custom headers and permissive CORS headers by default', async () => {
    const slug = await configuredBin({ response: { headers: [{ key: 'X-Trace', value: 'abc' }] } });
    const res = await request(app).post(`/hook/${slug}`).send({ a: 1 });
    expect(res.status).toBe(200);
    expect(res.headers['x-trace']).toBe('abc');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('sandboxes every response so a bin page cannot run on the app origin', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({
        response: { headers: [{ key: 'Content-Security-Policy', value: 'default-src *' }] },
      });
    expect(res.status).toBe(400);
    // A CSP header stored before it was reserved is skipped, not sent.
    await Bin.updateOne(
      { slug },
      { 'response.headers': [{ key: 'Content-Security-Policy', value: 'default-src *' }] },
    );
    const hook = await request(app).post(`/hook/${slug}`);
    expect(hook.headers['content-security-policy']).toBe('sandbox');
  });

  it('sends no CORS headers when cors is off', async () => {
    const slug = await configuredBin({ response: { cors: false } });
    const res = await request(app).post(`/hook/${slug}`).set('Origin', 'https://a.example');
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });

  it('rejects a header injection attempt in PATCH and keeps the old headers', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { headers: [{ key: 'X-A', value: 'x\r\nSet-Cookie: s=1' }] } });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('response.headers.0.value');
  });
});

describe('CORS preflight', () => {
  const preflight = (slug) =>
    request(app)
      .options(`/hook/${slug}`)
      .set('Origin', 'https://a.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type, x-signature');

  it('answers 204 with the allowed methods and headers, and still captures it', async () => {
    const slug = await configuredBin({ response: { status: 500 } });
    const res = await preflight(slug);
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-methods']).toMatch(/POST/);
    expect(res.headers['access-control-allow-headers']).toBe('content-type, x-signature');
    const stored = await latest(slug);
    expect(stored.method).toBe('OPTIONS');
    expect(stored.responseStatus).toBe(204);
  });

  it('treats a preflight like any request when cors is off', async () => {
    const slug = await configuredBin({ response: { cors: false, status: 418 } });
    expect((await preflight(slug)).status).toBe(418);
  });

  it('gives a plain OPTIONS (no preflight headers) the normal response', async () => {
    const slug = await configuredBin({ response: { status: 202 } });
    expect((await request(app).options(`/hook/${slug}`)).status).toBe(202);
  });
});

describe('response delay', () => {
  it('holds the response for the configured delay and records it', async () => {
    const slug = await configuredBin({ response: { delayMs: 150 } });
    const started = performance.now();
    const res = await request(app).post(`/hook/${slug}`).send({});
    expect(res.status).toBe(200);
    expect(performance.now() - started).toBeGreaterThanOrEqual(140);
    expect((await latest(slug)).responseLatencyMs).toBe(150);
  });

  it('stores the request before the delay ends', async () => {
    const slug = await configuredBin({ response: { delayMs: 400 } });
    const pending = request(app).post(`/hook/${slug}`).send({ early: true });
    const done = pending.then((r) => r);
    let stored = null;
    for (let i = 0; i < 30 && !stored; i += 1) {
      await new Promise((r) => setTimeout(r, 10));
      stored = await latest(slug);
    }
    expect(stored?.parsedBody).toEqual({ early: true });
    expect((await done).status).toBe(200);
  });

  it('rejects delays over 30s and jitter over 50%', async () => {
    const { slug, manageToken } = await createTestBin();
    const patch = (body) =>
      request(app).patch(`/api/bins/${slug}`).set('X-Manage-Token', manageToken).send(body);
    expect((await patch({ response: { delayMs: 30_001 } })).status).toBe(400);
    expect((await patch({ response: { jitterPct: 51 } })).status).toBe(400);
    expect((await patch({ response: { delayMs: 30_000, jitterPct: 50 } })).status).toBe(200);
  });
});

describe('held-connection cap', () => {
  const waitFor = async (check, ms = 1000) => {
    const until = Date.now() + ms;
    while (!check()) {
      if (Date.now() > until) throw new Error('condition not met in time');
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  it('sheds the request over the per-bin cap with 503 and Retry-After, and still captures it', async () => {
    const slug = await configuredBin({ response: { delayMs: 1500 } });
    const cap = env.MAX_HELD_CONNECTIONS_PER_BIN;
    const held = Array.from({ length: cap }, () =>
      request(app)
        .post(`/hook/${slug}`)
        .then((r) => r),
    );
    await waitFor(() => heldConnections.count(slug).bin === cap, 1200);

    const shed = await request(app).post(`/hook/${slug}`).send({ late: true });
    expect(shed.status).toBe(503);
    expect(shed.headers['retry-after']).toBe('5');
    expect(shed.body.error.code).toBe('TOO_MANY_HELD_CONNECTIONS');
    expect((await latest(slug)).responseStatus).toBe(503);

    const results = await Promise.all(held);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(heldConnections.count(slug).bin).toBe(0);
  });

  it('frees the slot as soon as the caller hangs up mid-delay', async () => {
    const slug = await configuredBin({ response: { delayMs: 5000 } });
    const aborted = request(app).post(`/hook/${slug}`).timeout(150);
    await expect(aborted).rejects.toThrow();
    // Well before the 5s delay would have ended.
    await waitFor(() => heldConnections.count(slug).bin === 0, 500);
  });

  it('does not take a slot for undelayed responses', async () => {
    const slug = await configuredBin({ response: { status: 201 } });
    await request(app).post(`/hook/${slug}`).expect(201);
    expect(heldConnections.count(slug)).toEqual({ total: 0, bin: 0 });
  });
});

describe('chaos', () => {
  const patchChaos = (slug, manageToken, chaos) =>
    request(app).patch(`/api/bins/${slug}`).set('X-Manage-Token', manageToken).send({ chaos });
  const hit = (slug) => request(app).post(`/hook/${slug}`).send({ n: 1 });

  it('fails the first N hits after saving, even on a bin with history', async () => {
    const { slug, manageToken } = await createTestBin();
    await captureMany(slug, 13);
    await hit(slug).expect(200);
    await patchChaos(slug, manageToken, { failFirstN: 2 }).expect(200);

    const statuses = [];
    for (let i = 0; i < 3; i += 1) statuses.push((await hit(slug)).status);
    expect(statuses).toEqual([503, 503, 200]);
  });

  it('sends a JSON failure body with the configured status and keeps CORS headers', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchChaos(slug, manageToken, { failFirstN: 1, failStatus: 429 }).expect(200);
    const res = await hit(slug);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ ok: false, chaos: 'failFirstN' });
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('restarts the count every time chaos settings are saved', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchChaos(slug, manageToken, { failFirstN: 1 }).expect(200);
    expect((await hit(slug)).status).toBe(503);
    expect((await hit(slug)).status).toBe(200);
    await patchChaos(slug, manageToken, { failStatus: 500 }).expect(200);
    expect((await hit(slug)).status).toBe(500);
  });

  it('does not restart the count when only the response changes', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchChaos(slug, manageToken, { failFirstN: 1 }).expect(200);
    await hit(slug).expect(503);
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { body: '{"changed":true}' } })
      .expect(200);
    await hit(slug).expect(200);
  });

  it('does not let test webhooks or preflights use up a fail-first slot', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchChaos(slug, manageToken, { failFirstN: 1 }).expect(200);
    await request(app).post(`/api/bins/${slug}/test-webhook`).send({}).expect(201);
    await request(app)
      .options(`/hook/${slug}`)
      .set('Origin', 'https://a.example')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect((await Bin.findOne({ slug })).chaos.hits).toBe(0);
    await hit(slug).expect(503);
  });

  it('always fails at 100% and never at 0%', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchChaos(slug, manageToken, { failRatePct: 100 }).expect(200);
    await hit(slug).expect(503);
    await patchChaos(slug, manageToken, { failRatePct: 0 }).expect(200);
    await hit(slug).expect(200);
  });
});

describe('connection drop and chaos metadata', () => {
  it('drops the connection and records the drop', async () => {
    const slug = await configuredBin({ chaos: { failFirstN: 1, dropConnection: true } });
    await expect(request(app).post(`/hook/${slug}`).send({ a: 1 })).rejects.toThrow(
      /socket hang up|ECONNRESET/,
    );
    const stored = await latest(slug);
    expect(stored).toMatchObject({
      chaosTriggered: true,
      chaosReason: 'drop',
      responseStatus: null,
    });
    // Only the first hit is dropped.
    await request(app).post(`/hook/${slug}`).expect(200);
  });

  it('records chaos metadata and returns it from the request list', async () => {
    const slug = await configuredBin({ chaos: { failFirstN: 1, failStatus: 502 } });
    await request(app).post(`/hook/${slug}`).expect(502);
    await request(app).post(`/hook/${slug}`).expect(200);
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(list.body.items.map((r) => [r.responseStatus, r.chaosTriggered, r.chaosReason])).toEqual(
      [
        [200, false, null],
        [502, true, 'failFirstN'],
      ],
    );
  });
});

describe('fail-first-N under concurrency', () => {
  it('fails exactly N of 20 simultaneous hits, never more or fewer', async () => {
    const slug = await configuredBin({ chaos: { failFirstN: 5 } });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => request(app).post(`/hook/${slug}`).send({ i })),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 503)).toHaveLength(5);
    expect(statuses.filter((s) => s === 200)).toHaveLength(15);

    const stored = await CapturedRequest.find({ binSlug: slug });
    expect(stored).toHaveLength(20);
    expect(stored.filter((r) => r.chaosTriggered)).toHaveLength(5);
    expect(new Set(stored.map((r) => r.seq)).size).toBe(20);
    expect((await Bin.findOne({ slug })).chaos.hits).toBe(20);
  });
});
