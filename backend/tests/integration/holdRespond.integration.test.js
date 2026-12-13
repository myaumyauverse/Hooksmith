// Why: end-to-end HTTP + DB integration tests for M15 Hold & Respond (resolve, timeout, 409,
// ownership, client disconnect cleanup, and held-connection cap shedding).
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { heldConnections } from '../../src/lib/heldConnections.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { holdRegistry } from '../../src/services/holdRespondService.js';
import { createTestBin } from '../helpers/factories.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

let server;
let baseUrl;

beforeAll(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  holdRegistry.closeAll();
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});

async function waitForPendingRequest(slug, seq = 1) {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const doc = await CapturedRequest.findOne({ binSlug: slug, seq }).lean();
    if (doc && doc.pending) return doc;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timed out waiting for pending request seq=${seq} on ${slug}`);
}

async function createHoldBin(responsePatch) {
  const created = await createTestBin();
  await request(app)
    .patch(`/api/bins/${created.slug}`)
    .set('X-Manage-Token', created.manageToken)
    .send({ response: responsePatch })
    .expect(200);
  return created;
}

describe('M15 Hold & Respond', () => {
  it('resolves held caller manually via POST /api/requests/:id/respond and guards 409', async () => {
    const { slug, manageToken } = await createHoldBin({
      listenSeconds: 5,
      status: 200,
      body: '{"default":true}',
    });

    const callerPromise = fetch(`${baseUrl}/hook/${slug}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"orderId":99}',
    });

    const pendingDoc = await waitForPendingRequest(slug, 1);
    const id = String(pendingDoc._id);

    // Ownership checks: no token -> 401, wrong token -> 403.
    await request(app).post(`/api/requests/${id}/respond`).send({ status: 200 }).expect(401);
    await request(app)
      .post(`/api/requests/${id}/respond`)
      .set('X-Manage-Token', 'wrong-token')
      .send({ status: 200 })
      .expect(403);

    const respondRes = await request(app)
      .post(`/api/requests/${id}/respond`)
      .set('X-Manage-Token', manageToken)
      .send({
        status: 201,
        contentType: 'application/json',
        body: '{"handled":"manually"}',
        headers: [{ key: 'X-Manual-Reply', value: 'yes' }],
      })
      .expect(200);

    expect(respondRes.body.request.pending).toBe(false);
    expect(respondRes.body.request.responseStatus).toBe(201);

    const callerRes = await callerPromise;
    expect(callerRes.status).toBe(201);
    expect(callerRes.headers.get('x-manual-reply')).toBe('yes');
    expect(callerRes.headers.get('content-security-policy')).toBe('sandbox');
    expect(await callerRes.text()).toBe('{"handled":"manually"}');
    expect(holdRegistry.size()).toBe(0);

    // Double respond is rejected with 409.
    const secondRes = await request(app)
      .post(`/api/requests/${id}/respond`)
      .set('X-Manage-Token', manageToken)
      .send({ status: 500 })
      .expect(409);
    expect(secondRes.body.error.code).toBe('RESPONSE_ALREADY_SENT');
  });

  it('falls back to bin default response on timeout', async () => {
    const { slug, manageToken } = await createHoldBin({
      listenSeconds: 1,
      status: 202,
      contentType: 'application/json',
      body: '{"fallback":true,"seq":{{hit}}}',
      templating: true,
    });

    const callerRes = await fetch(`${baseUrl}/hook/${slug}`, { method: 'POST', body: '{}' });
    expect(callerRes.status).toBe(202);
    expect(await callerRes.text()).toBe('{"fallback":true,"seq":1}');

    const doc = await CapturedRequest.findOne({ binSlug: slug, seq: 1 }).lean();
    expect(doc.pending).toBe(false);
    expect(doc.pendingUntil).toBeNull();
    expect(doc.responseStatus).toBe(202);
    expect(holdRegistry.size()).toBe(0);
    expect(heldConnections.count(slug).bin).toBe(0);

    await request(app)
      .post(`/api/requests/${doc._id}/respond`)
      .set('X-Manage-Token', manageToken)
      .send({ status: 200 })
      .expect(409);
  });

  it('cleans up registry entry and held-connection slot when caller aborts', async () => {
    const { slug } = await createHoldBin({ listenSeconds: 10 });

    const ac = new AbortController();
    const caller = fetch(`${baseUrl}/hook/${slug}`, { method: 'POST', signal: ac.signal }).catch(
      () => {},
    );
    const pendingDoc = await waitForPendingRequest(slug, 1);

    ac.abort();
    await caller;

    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && holdRegistry.has(pendingDoc._id)) {
      await new Promise((r) => setTimeout(r, 15));
    }

    expect(holdRegistry.has(pendingDoc._id)).toBe(false);
    expect(heldConnections.count(slug).bin).toBe(0);
    const finalized = await CapturedRequest.findById(pendingDoc._id).lean();
    expect(finalized.pending).toBe(false);
  });

  it('enforces held-connection cap with 503 Retry-After and cleans up', async () => {
    const { slug } = await createHoldBin({ listenSeconds: 5, status: 200 });

    const cap = env.MAX_HELD_CONNECTIONS_PER_BIN;
    const controllers = [];
    for (let i = 0; i < cap; i += 1) {
      const ac = new AbortController();
      controllers.push(ac);
      fetch(`${baseUrl}/hook/${slug}?i=${i}`, { method: 'POST', signal: ac.signal }).catch(
        () => {},
      );
    }

    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && heldConnections.count(slug).bin < cap) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(heldConnections.count(slug).bin).toBe(cap);

    const overflow = await fetch(`${baseUrl}/hook/${slug}/overflow`, { method: 'POST' });
    expect(overflow.status).toBe(503);
    expect(overflow.headers.get('retry-after')).toBe('5');
    const body = await overflow.json();
    expect(body.error.code).toBe('TOO_MANY_HELD_CONNECTIONS');

    for (const c of controllers) c.abort();
    holdRegistry.closeAll();
    const cleanupDeadline = Date.now() + 2000;
    while (Date.now() < cleanupDeadline && heldConnections.count(slug).bin > 0) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(heldConnections.count(slug).bin).toBe(0);
  });
});
