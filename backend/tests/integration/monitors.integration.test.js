// Why: integration tests for M16 monitor CRUD, ownership, transition-only alerts, timeout -> down,
// 30-entry history cap, and concurrent scheduler double-check prevention.
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { Monitor } from '../../src/models/Monitor.js';
import {
  checkMonitorNow,
  MAX_MONITORS_PER_BIN,
  tickDueMonitors,
} from '../../src/services/monitorService.js';
import { createTestBin } from '../helpers/factories.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

let probeServer;
let probeBaseUrl;
let probeMode = 'ok';

beforeAll(async () => {
  await new Promise((resolve) => {
    probeServer = http.createServer((req, res) => {
      if (probeMode === 'hang') return; // Wait until client aborts on timeout.
      if (probeMode === 'fail') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end('{"healthy":false}');
        return;
      }
      if (probeMode === 'bad-keyword') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"healthy":false}');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"healthy":true}');
    });
    probeServer.listen(0, '127.0.0.1', resolve);
  });
  probeBaseUrl = `http://127.0.0.1:${probeServer.address().port}`;
});

afterAll(async () => {
  probeServer.closeAllConnections?.();
  await new Promise((resolve) => probeServer.close(resolve));
});

describe('M16 Monitors', () => {
  it('enforces manage token ownership, own-hook target guard, max cap, and bin delete cleanup', async () => {
    const { slug, manageToken } = await createTestBin();
    const other = await createTestBin();

    await request(app).get(`/api/bins/${slug}/monitors`).expect(401);
    await request(app)
      .get(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', other.manageToken)
      .expect(403);

    // Own Hooksmith catcher targets are rejected.
    await request(app)
      .post(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', manageToken)
      .send({ name: 'Self loop', url: `${env.PUBLIC_BASE_URL}/hook/${slug}` })
      .expect(400);

    const created = await request(app)
      .post(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', manageToken)
      .send({ name: 'Health', url: `${probeBaseUrl}/health`, keyword: 'healthy' })
      .expect(201);
    const monitorId = created.body.monitor.id;

    const listRes = await request(app)
      .get(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', manageToken)
      .expect(200);
    expect(listRes.body.monitors).toHaveLength(1);

    await request(app)
      .patch(`/api/bins/${slug}/monitors/${monitorId}`)
      .set('X-Manage-Token', manageToken)
      .send({ enabled: false })
      .expect(200);

    for (let i = 1; i < MAX_MONITORS_PER_BIN; i += 1) {
      await request(app)
        .post(`/api/bins/${slug}/monitors`)
        .set('X-Manage-Token', manageToken)
        .send({ name: `M${i}`, url: `${probeBaseUrl}/m${i}` })
        .expect(201);
    }

    const capRes = await request(app)
      .post(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', manageToken)
      .send({ name: 'Overflow', url: `${probeBaseUrl}/over` })
      .expect(400);
    expect(capRes.body.error.code).toBe('MONITOR_LIMIT_REACHED');

    // Delete bin cleans up monitors.
    await request(app).delete(`/api/bins/${slug}`).set('X-Manage-Token', manageToken).expect(200);
    expect(await Monitor.countDocuments({ binSlug: slug })).toBe(0);
  });

  it('fires alerts only on state transitions across unknown->up->down->down->up', async () => {
    const { slug, manageToken } = await createTestBin();
    const alerts = [];
    const notifyFn = jest.fn(async (msg) => {
      alerts.push(msg.message);
      return { ok: true };
    });

    const created = await request(app)
      .post(`/api/bins/${slug}/monitors`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'API Probe',
        url: `${probeBaseUrl}/health`,
        notify: {
          enabled: true,
          provider: 'discord',
          webhookUrl: 'https://discord.com/api/webhooks/1/abc',
        },
      })
      .expect(201);
    const id = created.body.monitor.id;

    // 1. unknown -> up (no alert)
    probeMode = 'ok';
    const r1 = await checkMonitorNow(slug, id, { notifyFn });
    expect(r1.state).toBe('up');
    expect(notifyFn).toHaveBeenCalledTimes(0);

    // 2. up -> down (1 alert)
    probeMode = 'fail';
    const r2 = await checkMonitorNow(slug, id, { notifyFn });
    expect(r2.state).toBe('down');
    expect(notifyFn).toHaveBeenCalledTimes(1);
    expect(alerts[0]).toMatch(/DOWN/);

    // 3. down -> down (no repeat alert)
    const r3 = await checkMonitorNow(slug, id, { notifyFn });
    expect(r3.state).toBe('down');
    expect(notifyFn).toHaveBeenCalledTimes(1);

    // 4. down -> up (1 recovery alert)
    probeMode = 'ok';
    const r4 = await checkMonitorNow(slug, id, { notifyFn });
    expect(r4.state).toBe('up');
    expect(notifyFn).toHaveBeenCalledTimes(2);
    expect(alerts[1]).toMatch(/RECOVERED/);
  });

  it('counts probe timeout as down and caps check history at 30 entries', async () => {
    const { slug } = await createTestBin();
    const doc = await Monitor.create({
      binSlug: slug,
      name: 'Slow Probe',
      url: `${probeBaseUrl}/slow`,
      timeoutMs: 1000,
      intervalSeconds: 60,
    });

    probeMode = 'hang';
    const afterTimeout = await checkMonitorNow(slug, doc._id);
    expect(afterTimeout.state).toBe('down');
    expect(afterTimeout.history[0].error).toMatch(/TIMEOUT/);

    probeMode = 'ok';
    for (let i = 0; i < 32; i += 1) {
      await checkMonitorNow(slug, doc._id);
    }
    const final = await Monitor.findById(doc._id).lean();
    expect(final.history).toHaveLength(30);
    expect(final.state).toBe('up');
  });

  it('prevents two concurrent scheduler ticks from checking the same due monitor twice', async () => {
    const { slug } = await createTestBin();
    await Monitor.create({
      binSlug: slug,
      name: 'Concurrent Guard',
      url: `${probeBaseUrl}/health`,
      enabled: true,
      intervalSeconds: 60,
      nextCheckAt: new Date(Date.now() - 10_000),
    });

    let slowCalls = 0;
    const slowFetch = async () => {
      slowCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return { status: 200, latencyMs: 40, bodySnippet: '{"healthy":true}', error: null };
    };

    const [a, b] = await Promise.all([
      tickDueMonitors({ fetchImpl: slowFetch }),
      tickDueMonitors({ fetchImpl: slowFetch }),
    ]);

    expect(a + b).toBe(1);
    expect(slowCalls).toBe(1);
    const updated = await Monitor.findOne({ binSlug: slug }).lean();
    expect(updated.state).toBe('up');
    expect(updated.lockedAt).toBeNull();
    expect(updated.nextCheckAt.getTime()).toBeGreaterThan(Date.now());
  });
});
