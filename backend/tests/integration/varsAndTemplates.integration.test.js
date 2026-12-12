import http from 'node:http';
import request from 'supertest';
import { app } from '../../src/app.js';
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

describe('per-bin global variables & built-in rule templates', () => {
  it('lists built-in rule templates publicly', async () => {
    const res = await request(app).get('/api/rule-templates');
    expect(res.status).toBe(200);
    expect(res.body.templates.length).toBeGreaterThanOrEqual(4);
    expect(res.body.templates[0]).toHaveProperty('rule.actions');
  });

  it('masks vars in API responses, keeps them out of public GET bin, and injects {{vars.x}} in actions', async () => {
    const received = [];
    const target = await startTargetServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        received.push({ url: req.url, body: Buffer.concat(chunks).toString('utf8') });
        res.writeHead(200).end('ok');
      });
    });

    try {
      const { slug, manageToken } = await createTestBin();
      expect((await request(app).get(`/api/bins/${slug}/vars`)).status).toBe(401);

      const patchRes = await request(app)
        .patch(`/api/bins/${slug}/vars`)
        .set('X-Manage-Token', manageToken)
        .send({ set: { slack_url: `${target.url}/slack-secret`, api_key: 'sec_123' } });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.vars).toEqual([
        { key: 'api_key', masked: '••••' },
        { key: 'slack_url', masked: '••••' },
      ]);

      // Public GET bin shows varKeys only, never values
      const pub = await request(app).get(`/api/bins/${slug}`);
      expect(pub.body.bin.varKeys.sort()).toEqual(['api_key', 'slack_url']);
      expect(JSON.stringify(pub.body)).not.toContain('sec_123');
      expect(JSON.stringify(pub.body)).not.toContain('slack-secret');

      // Rule uses {{vars.slack_url}} and {{vars.api_key}}
      await request(app)
        .post(`/api/bins/${slug}/rules`)
        .set('X-Manage-Token', manageToken)
        .send({
          name: 'Slack using var',
          conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
          actions: [
            {
              type: 'notify',
              provider: 'slack',
              webhookUrl: '{{vars.slack_url}}',
              message: 'Key={{vars.api_key}}',
            },
          ],
        });

      await request(app).post(`/hook/${slug}`).send({ ok: true });
      expect(await Job.countDocuments({ binSlug: slug })).toBe(1);

      const worker = createWorker({
        intervalMs: 60_000,
        execute: (job) => runAction(job, { safeFetchOpts: { allowPrivate: true } }),
      });
      await worker.tick();
      await worker.stop();

      expect(received).toHaveLength(1);
      expect(received[0].url).toBe('/slack-secret');
      expect(JSON.parse(received[0].body)).toEqual({ text: 'Key=sec_123' });

      // Unset a variable
      const unsetRes = await request(app)
        .patch(`/api/bins/${slug}/vars`)
        .set('X-Manage-Token', manageToken)
        .send({ unset: ['api_key'] });
      expect(unsetRes.body.vars).toEqual([{ key: 'slack_url', masked: '••••' }]);
    } finally {
      await target.close();
    }
  });
});
