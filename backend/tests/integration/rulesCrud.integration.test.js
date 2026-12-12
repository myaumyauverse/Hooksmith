import request from 'supertest';
import { app } from '../../src/app.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const sampleRule = (name = 'Rule 1') => ({
  name,
  match: 'all',
  conditions: [{ path: 'body.type', op: 'eq', value: 'payment.failed' }],
  actions: [{ type: 'respond', status: 402, body: '{"blocked":true}' }],
});

describe('rules CRUD API', () => {
  it('requires manage token for list, create, update, and delete', async () => {
    const { slug, manageToken } = await createTestBin();
    expect((await request(app).get(`/api/bins/${slug}/rules`)).status).toBe(401);
    expect((await request(app).post(`/api/bins/${slug}/rules`).send(sampleRule())).status).toBe(
      401,
    );

    const created = await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send(sampleRule());
    expect(created.status).toBe(201);
    const ruleId = created.body.rule.id;

    expect(
      (await request(app).patch(`/api/bins/${slug}/rules/${ruleId}`).send({ enabled: false }))
        .status,
    ).toBe(401);
    expect((await request(app).delete(`/api/bins/${slug}/rules/${ruleId}`)).status).toBe(401);
  });

  it('creates, lists, updates, deletes rules and hides raw rules on public GET bin', async () => {
    const { slug, manageToken } = await createTestBin();

    const createRes = await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send(sampleRule('Stripe fail'));
    expect(createRes.status).toBe(201);
    const { id } = createRes.body.rule;
    expect(id).toBeTruthy();

    // Public bin view exposes rulesCount only, not rule URLs/headers.
    const pub = await request(app).get(`/api/bins/${slug}`);
    expect(pub.body.bin.rulesCount).toBe(1);
    expect(pub.body.bin.rules).toBeUndefined();

    const listRes = await request(app)
      .get(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken);
    expect(listRes.status).toBe(200);
    expect(listRes.body.rules).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/bins/${slug}/rules/${id}`)
      .set('X-Manage-Token', manageToken)
      .send({ enabled: false, queue: { maxRetries: 5 } });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.rule.enabled).toBe(false);
    expect(patchRes.body.rule.queue).toEqual({ concurrency: 1, ratePerMin: 60, maxRetries: 5 });

    const delRes = await request(app)
      .delete(`/api/bins/${slug}/rules/${id}`)
      .set('X-Manage-Token', manageToken);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(1);

    const after = await request(app)
      .get(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken);
    expect(after.body.rules).toEqual([]);
  });

  it('enforces max 10 rules per bin', async () => {
    const { slug, manageToken } = await createTestBin();
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post(`/api/bins/${slug}/rules`)
        .set('X-Manage-Token', manageToken)
        .send(sampleRule(`Rule ${i}`));
      expect(res.status).toBe(201);
    }
    const eleventh = await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send(sampleRule('Rule 11'));
    expect(eleventh.status).toBe(400);
    expect(eleventh.body.error.code).toBe('RULE_LIMIT_REACHED');
  });
});
