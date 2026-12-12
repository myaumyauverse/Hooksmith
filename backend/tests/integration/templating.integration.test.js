// Why: response templating end to end: the flag is saved through PATCH like the UI does, and the
// catcher renders the body from the request it just stored, without ever failing on a bad template.
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

async function configuredBin(response) {
  const { slug, manageToken } = await createTestBin();
  const res = await request(app)
    .patch(`/api/bins/${slug}`)
    .set('X-Manage-Token', manageToken)
    .send({ response })
    .expect(200);
  return { slug, saved: res.body.bin };
}

describe('templated responses', () => {
  it('renders the body from the request and the hit number', async () => {
    const { slug } = await configuredBin({
      templating: true,
      body: '{"got":"{{request.body.id}}","q":"{{request.query.x}}","hit":{{hit}}}',
    });
    await request(app).post(`/hook/${slug}`).send({ id: 'first' });
    const res = await request(app).post(`/hook/${slug}?x=1`).send({ id: 'evt_9' });
    expect(res.body).toEqual({ got: 'evt_9', q: '1', hit: 2 });
  });

  it('sends the template text as is when templating is off', async () => {
    const { slug } = await configuredBin({ contentType: 'text/plain', body: 'hi {{hit}}' });
    const res = await request(app).post(`/hook/${slug}`).send('x');
    expect(res.text).toBe('hi {{hit}}');
  });

  it('still answers and captures for hostile or broken templates', async () => {
    const { slug } = await configuredBin({
      templating: true,
      contentType: 'text/plain',
      body: '[{{constructor.constructor("return process")()}}][{{request.body.__proto__}}][{{hit',
    });
    const res = await request(app)
      .post(`/hook/${slug}`)
      .set('Content-Type', 'application/json')
      .send('{"__proto__":{"polluted":1}}');
    expect(res.status).toBe(200);
    expect(res.text).toBe('[][][{{hit');
    expect({}.polluted).toBeUndefined();
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(list.body.items).toHaveLength(1);
  });

  it('never templates a chaos failure', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { templating: true, body: '{{hit}}' }, chaos: { failFirstN: 1 } })
      .expect(200);
    const res = await request(app).post(`/hook/${slug}`);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.ok).toBe(false);
  });

  it('rejects a non-boolean templating flag', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { templating: 'yes' } })
      .expect(400);
  });

  it('returns the flag with the bin', async () => {
    const { saved } = await configuredBin({ templating: true });
    expect(saved.response.templating).toBe(true);
  });
});
