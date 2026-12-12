import http from 'node:http';
import request from 'supertest';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { Job } from '../../src/models/Job.js';
import { runAction } from '../../src/services/actionRunner.js';
import { createWorker } from '../../src/services/queueService.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

function startTargetServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

describe('async rule actions (forward, http_request, notify)', () => {
  it('enqueues and executes forward, http_request, and discord notify through safeFetch', async () => {
    const received = [];
    const target = await startTargetServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        received.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"received":true}');
      });
    });

    try {
      const { slug, manageToken } = await createTestBin();
      await request(app)
        .post(`/api/bins/${slug}/rules`)
        .set('X-Manage-Token', manageToken)
        .send({
          name: 'Payment failed workflow',
          queue: { concurrency: 3 },
          conditions: [{ path: 'body.type', op: 'eq', value: 'payment.failed' }],
          actions: [
            { type: 'forward', targetUrl: `${target.url}/forward` },
            {
              type: 'http_request',
              url: `${target.url}/custom/{{request.body.id}}`,
              method: 'PUT',
              headers: [{ key: 'X-Custom', value: '{{request.body.type}}' }],
              body: '{"id":"{{request.body.id}}"}',
            },
            {
              type: 'notify',
              provider: 'discord',
              webhookUrl: `${target.url}/discord`,
              message: 'Alert: {{request.body.id}}',
            },
          ],
        });

      const hookRes = await request(app)
        .post(`/hook/${slug}`)
        .set('X-Origin-Test', 'keep-me')
        .send({ type: 'payment.failed', id: 'pay_99' });
      expect(hookRes.status).toBe(200);

      // Enqueued 3 jobs asynchronously
      const jobs = await Job.find({ binSlug: slug }).sort({ actionIndex: 1 }).lean();
      expect(jobs).toHaveLength(3);

      const worker = createWorker({
        intervalMs: 60_000,
        execute: (job) => runAction(job, { safeFetchOpts: { allowPrivate: true } }),
      });
      await worker.tick();
      await worker.stop();

      expect(received).toHaveLength(3);
      const fwd = received.find((r) => r.url === '/forward');
      expect(fwd.method).toBe('POST');
      expect(fwd.headers['x-origin-test']).toBe('keep-me');
      expect(JSON.parse(fwd.body)).toEqual({ type: 'payment.failed', id: 'pay_99' });

      const custom = received.find((r) => r.url === '/custom/pay_99');
      expect(custom.method).toBe('PUT');
      expect(custom.headers['x-custom']).toBe('payment.failed');
      expect(custom.body).toBe('{"id":"pay_99"}');

      const notify = received.find((r) => r.url === '/discord');
      expect(notify.method).toBe('POST');
      expect(JSON.parse(notify.body)).toEqual({ content: 'Alert: pay_99' });

      const stored = await CapturedRequest.findOne({ binSlug: slug }).lean();
      expect(stored.actionResults).toHaveLength(3);
      expect(stored.actionResults.every((a) => a.status === 200 && a.error === null)).toBe(true);
    } finally {
      await target.close();
    }
  });

  it('action failure (dead port or SSRF-blocked target) never breaks webhook capture', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Broken forward',
        conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
        actions: [{ type: 'forward', targetUrl: 'http://127.0.0.1:59998/nope' }],
        queue: { concurrency: 1, ratePerMin: 60, maxRetries: 0 },
      });

    const hookRes = await request(app).post(`/hook/${slug}`).send({ ok: true });
    expect(hookRes.status).toBe(200);

    const worker = createWorker({
      intervalMs: 60_000,
      execute: (job) => runAction(job, { safeFetchOpts: { allowPrivate: false } }),
    });
    await worker.tick();
    await worker.stop();

    const job = await Job.findOne({ binSlug: slug }).lean();
    expect(job.status).toBe('dead');
    expect(job.lastError).toMatch(/BLOCKED_TARGET/);

    const stored = await CapturedRequest.findOne({ binSlug: slug }).lean();
    expect(stored.actionResults[0].error).toMatch(/BLOCKED_TARGET/);
  });
});
