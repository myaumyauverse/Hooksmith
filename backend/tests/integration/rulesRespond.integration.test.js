import request from 'supertest';
import { app } from '../../src/app.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

describe('conditional respond rules', () => {
  it('overrides status, headers, and templated body for the first matching rule', async () => {
    const { slug, manageToken } = await createTestBin();

    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Block high amount',
        conditions: [{ path: 'body.amount', op: 'gt', value: 1000 }],
        actions: [
          {
            type: 'respond',
            status: 402,
            contentType: 'application/json',
            headers: [{ key: 'X-Rule-Matched', value: 'high-amount' }],
            body: '{"error":"limit","amount":{{request.body.amount}},"hit":{{hit}}}',
          },
        ],
      });

    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Second rule should lose to first',
        conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
        actions: [{ type: 'respond', status: 202, body: '{"second":true}' }],
      });

    const high = await request(app).post(`/hook/${slug}`).send({ amount: 1500 });
    expect(high.status).toBe(402);
    expect(high.headers['x-rule-matched']).toBe('high-amount');
    expect(high.headers['content-security-policy']).toBe('sandbox');
    expect(JSON.parse(high.text)).toEqual({ error: 'limit', amount: 1500, hit: 1 });

    // Below threshold falls through to second matching rule (202).
    const low = await request(app).post(`/hook/${slug}`).send({ amount: 500 });
    expect(low.status).toBe(202);
    expect(JSON.parse(low.text)).toEqual({ second: true });

    // Non-matching method uses the bin default (200).
    const getRes = await request(app).get(`/hook/${slug}`);
    expect(getRes.status).toBe(200);

    // Stored request records the overridden status.
    const listed = await request(app).get(`/api/bins/${slug}/requests`);
    expect(listed.body.items.map((r) => r.responseStatus)).toEqual([200, 202, 402]);
  });

  it('never leaks redacted fields into a respond-rule template', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ redaction: { bodyPaths: ['secret'] } });

    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Echo',
        conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
        actions: [
          {
            type: 'respond',
            status: 200,
            contentType: 'text/plain',
            body: '{{request.body.secret}}',
          },
        ],
      });

    const res = await request(app).post(`/hook/${slug}`).send({ secret: 'top-secret-123' });
    expect(res.status).toBe(200);
    expect(res.text).toBe('[REDACTED]');
    expect(res.text).not.toContain('top-secret-123');
  });

  it('gives chaos failure precedence over respond rules', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ chaos: { failFirstN: 1, failStatus: 503 } });

    await request(app)
      .post(`/api/bins/${slug}/rules`)
      .set('X-Manage-Token', manageToken)
      .send({
        name: 'Always 201',
        conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
        actions: [{ type: 'respond', status: 201, body: '{"created":true}' }],
      });

    const first = await request(app).post(`/hook/${slug}`).send({});
    expect(first.status).toBe(503);
    const second = await request(app).post(`/hook/${slug}`).send({});
    expect(second.status).toBe(201);
  });
});
