import http from 'node:http';
import request from 'supertest';
import { app } from '../../src/app.js';
import { Job } from '../../src/models/Job.js';
import { runAction } from '../../src/services/actionRunner.js';
import { createWorker } from '../../src/services/queueService.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        port,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

describe('M11 acceptance: payment.failed -> notify + forward, retries -> dead -> manual retry', () => {
  it('retries dead target with backoff until dead, then manual retry delivers once target is up', async () => {
    const seen = [];
    let target = await startServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        seen.push({ url: req.url, body: Buffer.concat(chunks).toString('utf8') });
        res.writeHead(200).end('ok');
      });
    });
    const deadPort = target.port;
    const baseUrl = target.url;
    // Close target immediately so both Discord notify and forward fail with ECONNREFUSED.
    await target.close();

    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}/vars`)
      .set('X-Manage-Token', manageToken)
      .send({ set: { discord_url: `${baseUrl}/discord` } });

    const ruleRes = await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Payment failed alert & forward',
        conditions: [{ path: 'body.type', op: 'eq', value: 'payment.failed' }],
        actions: [
          {
            type: 'notify',
            provider: 'discord',
            webhookUrl: '{{vars.discord_url}}',
            message: 'Failed {{request.body.id}}',
          },
          { type: 'forward', targetUrl: `${baseUrl}/forward` },
        ],
        queue: { concurrency: 2, ratePerMin: 120, maxRetries: 2 },
      });
    expect(ruleRes.status).toBe(201);

    const hookRes = await request(app)
      .post(`/hook/${slug}`)
      .send({ type: 'payment.failed', id: 'pi_42' });
    expect(hookRes.status).toBe(200);

    let clock = Date.now() + 100;
    const worker = createWorker({
      intervalMs: 60_000,
      now: () => new Date(clock),
      rng: () => 0.5,
      backoffBaseMs: 1000,
      execute: (job) => runAction(job, { safeFetchOpts: { allowPrivate: true } }),
    });

    const runTick = async () => {
      await worker.tick();
      while (worker.inFlightCount() > 0) {
        await new Promise((r) => setTimeout(r, 15));
      }
    };

    // Attempt 1 (initial) + 2 retries (backoff 1000ms, 2000ms) -> dead
    await runTick();
    clock += 1000;
    await runTick();
    clock += 2000;
    await runTick();

    const deadJobsRes = await request(app)
      .get(`/api/bins/${slug}/jobs?status=dead`)
      .set('X-Manage-Token', manageToken);
    expect(deadJobsRes.body.jobs).toHaveLength(2);
    expect(deadJobsRes.body.jobs.every((j) => j.lastError?.includes('ECONNREFUSED'))).toBe(true);

    // Bring a server back up on the same port and manually retry both dead jobs
    const recoveredServer = await new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          seen.push({ url: req.url, body: Buffer.concat(chunks).toString('utf8') });
          res.writeHead(200).end('ok');
        });
      });
      server.listen(deadPort, '127.0.0.1', () =>
        resolve({ close: () => new Promise((r) => server.close(r)) }),
      );
    });

    try {
      for (const j of deadJobsRes.body.jobs) {
        const retryRes = await request(app)
          .post(`/api/jobs/${j.id}/retry`)
          .set('X-Manage-Token', manageToken);
        expect(retryRes.status).toBe(200);
        expect(retryRes.body.job.status).toBe('pending');
      }

      clock = Date.now() + 1000;
      await runTick();
      await worker.stop();

      expect(seen).toHaveLength(2);
      const discordHit = seen.find((s) => s.url === '/discord');
      const forwardHit = seen.find((s) => s.url === '/forward');
      expect(JSON.parse(discordHit.body)).toEqual({ content: 'Failed pi_42' });
      expect(JSON.parse(forwardHit.body)).toEqual({ type: 'payment.failed', id: 'pi_42' });

      const doneCount = await Job.countDocuments({ binSlug: slug, status: 'done' });
      expect(doneCount).toBe(2);
    } finally {
      await recoveredServer.close();
    }
  });
});
