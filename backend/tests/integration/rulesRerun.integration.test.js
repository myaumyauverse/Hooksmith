import request from 'supertest';
import { app } from '../../src/app.js';
import { Job } from '../../src/models/Job.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

describe('rule re-run on past requests', () => {
  it('enqueues matching past requests with distinct rerunKeys and enforces manage token', async () => {
    const { slug, manageToken } = await createTestBin();

    await request(app).post(`/hook/${slug}`).send({ type: 'payment.failed', n: 1 });
    await request(app).post(`/hook/${slug}`).send({ type: 'payment.succeeded', n: 2 });
    await request(app).post(`/hook/${slug}`).send({ type: 'payment.failed', n: 3 });

    const created = await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Late notify',
        conditions: [{ path: 'body.type', op: 'eq', value: 'payment.failed' }],
        actions: [
          {
            type: 'notify',
            provider: 'slack',
            webhookUrl: 'https://hooks.slack.com/services/T/B/X',
            message: 'Failed {{request.body.n}}',
          },
        ],
      });
    const ruleId = created.body.rule.id;

    // Unauthorized without manage token
    expect(
      (await request(app).post(`/api/bins/${slug}/rules/${ruleId}/rerun`).send({ all: true }))
        .status,
    ).toBe(401);

    // Rerun all matching past requests
    const r1 = await request(app)
      .post(`/api/bins/${slug}/rules/${ruleId}/rerun`)
      .set('X-Manage-Token', manageToken)
      .send({ all: true });
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ scanned: 3, matched: 2, enqueued: 2 });

    // Second rerun with specific requestIds creates new jobs without colliding
    const listed = await request(app).get(`/api/bins/${slug}/requests`);
    const ids = listed.body.items.map((r) => r.id);
    const r2 = await request(app)
      .post(`/api/bins/${slug}/rules/${ruleId}/rerun`)
      .set('X-Manage-Token', manageToken)
      .send({ requestIds: [ids[0], ids[0]] }); // duplicate id in payload deduplicated
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ scanned: 1, matched: 1, enqueued: 1 });

    expect(await Job.countDocuments({ binSlug: slug })).toBe(3);
  });
});
