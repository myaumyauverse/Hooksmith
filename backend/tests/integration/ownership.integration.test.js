// Why: bins have no accounts, so the manage token is the only thing standing between a stranger and
// a bin's settings, data and outbound HTTP. This matrix walks EVERY token-protected route and proves
// that no token (401), a made-up token (403) and another bin's real token (403) are all refused and
// change nothing, while the public read and capture routes work for anyone with the slug.
import request from 'supertest';
import mongoose from 'mongoose';
import { describe, it, expect, beforeEach } from '@jest/globals';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { Job } from '../../src/models/Job.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

let a; // the bin under attack
let b; // another bin whose real token is tried against a
let reqId;
let ruleId;
let jobId;

beforeEach(async () => {
  a = await createTestBin({ name: 'victim' });
  b = await createTestBin();
  await captureMany(a.slug, 2);
  reqId = String((await CapturedRequest.findOne({ binSlug: a.slug, seq: 1 }))._id);
  const rule = await request(app)
    .post(`/api/bins/${a.slug}/rules`)
    .set('X-Manage-Token', a.manageToken)
    .send({
      name: 'Rule',
      conditions: [{ path: 'method', op: 'eq', value: 'NOPE' }],
      actions: [{ type: 'respond', status: 202 }],
    });
  ruleId = rule.body.rule.id;
  const job = await Job.create({
    binSlug: a.slug,
    requestId: new mongoose.Types.ObjectId(reqId),
    ruleId,
    actionIndex: 0,
    action: { type: 'forward', targetUrl: 'https://example.com/hook' },
    status: 'dead',
  });
  jobId = String(job._id);
});

/** Every route that needs the bin's manage token, with a body that passes validation. */
const protectedRoutes = () => [
  ['patch', `/api/bins/${a.slug}`, { name: 'pwned' }],
  ['delete', `/api/bins/${a.slug}`],
  ['get', `/api/bins/${a.slug}/manage`],
  ['delete', `/api/bins/${a.slug}/requests`],
  // Port 1 on loopback refuses at once (private targets are allowed in tests): no real network.
  ['post', `/api/requests/${reqId}/replay`, { targetUrl: 'http://127.0.0.1:1/' }],
  ['post', `/api/requests/${reqId}/verify-signature`, { secret: 's', scheme: 'github' }],
  ['patch', `/api/requests/${reqId}`, { pinned: true }],
  ['delete', `/api/requests/${reqId}`],
  ['get', `/api/bins/${a.slug}/rules`],
  [
    'post',
    `/api/bins/${a.slug}/rules`,
    {
      name: 'Evil',
      conditions: [{ path: 'method', op: 'exists' }],
      actions: [{ type: 'respond', status: 500 }],
    },
  ],
  ['patch', `/api/bins/${a.slug}/rules/${ruleId}`, { name: 'pwned' }],
  ['delete', `/api/bins/${a.slug}/rules/${ruleId}`],
  ['post', `/api/bins/${a.slug}/rules/${ruleId}/rerun`, { all: true }],
  ['get', `/api/bins/${a.slug}/jobs`],
  ['post', `/api/jobs/${jobId}/retry`],
  ['get', `/api/bins/${a.slug}/vars`],
  ['patch', `/api/bins/${a.slug}/vars`, { set: { stolen: 'yes' } }],
];

function call(method, url, body, token) {
  let req = request(app)[method](url);
  if (token !== undefined) req = req.set('X-Manage-Token', token);
  return body ? req.send(body) : req;
}

/** Snapshot of everything a protected route could change. */
async function stateOfA() {
  const bin = await Bin.findOne({ slug: a.slug }).lean();
  const requests = await CapturedRequest.find({ binSlug: a.slug }).sort({ seq: 1 }).lean();
  const jobs = await Job.find({ binSlug: a.slug }).lean();
  return {
    name: bin?.name,
    rules: bin?.rules?.map((r) => r.name),
    vars: bin?.vars,
    requests: requests.map((r) => [r.seq, r.pinned]),
    jobs: jobs.map((j) => [String(j._id), j.status, j.attempts]),
  };
}

describe('ownership matrix', () => {
  const cases = [
    ['no token', () => undefined, 401, 'MANAGE_TOKEN_REQUIRED'],
    ['a made-up token', () => 'x'.repeat(43), 403, 'INVALID_MANAGE_TOKEN'],
    ["another bin's real token", () => b.manageToken, 403, 'INVALID_MANAGE_TOKEN'],
  ];

  it.each(cases)(
    'every protected route refuses %s and changes nothing',
    async (_l, token, s, c) => {
      const before = await stateOfA();
      const routes = protectedRoutes();
      expect(routes).toHaveLength(17);
      for (const [method, url, body] of routes) {
        const res = await call(method, url, body, token());
        expect({ route: `${method.toUpperCase()} ${url}`, status: res.status }).toEqual({
          route: `${method.toUpperCase()} ${url}`,
          status: s,
        });
        expect(res.body.error.code).toBe(c);
      }
      expect(await stateOfA()).toEqual(before);
    },
  );

  it('the right token is accepted on every protected route', async () => {
    // Run the destructive ones last so the earlier ones still have something to act on.
    const routes = protectedRoutes();
    const last = [`/api/requests/${reqId}`, `/api/bins/${a.slug}/requests`, `/api/bins/${a.slug}`];
    const order = (r) => (r[0] === 'delete' ? 2 + last.indexOf(r[1]) : 0);
    routes.sort((x, y) => order(x) - order(y));
    for (const [method, url, body] of routes) {
      const res = await call(method, url, body, a.manageToken);
      // Replay reports the refused connection as its outcome; the route itself still succeeds.
      expect({ route: `${method.toUpperCase()} ${url}`, ok: res.status < 300 }).toEqual({
        route: `${method.toUpperCase()} ${url}`,
        ok: true,
      });
    }
    expect(await Bin.exists({ slug: a.slug })).toBeNull();
  });
});

describe('public routes need only the slug', () => {
  it('reads, exports, curl, diff, capture and test webhooks work without a token', async () => {
    const reqB = String((await CapturedRequest.findOne({ binSlug: a.slug, seq: 2 }))._id);
    const reads = [
      `/api/bins/${a.slug}`,
      `/api/bins/${a.slug}/requests`,
      `/api/bins/${a.slug}/export?format=json`,
      `/api/requests/${reqId}/curl?bin=${a.slug}`,
      `/api/requests/diff?bin=${a.slug}&a=${reqId}&b=${reqB}`,
    ];
    for (const url of reads)
      expect({ url, status: (await request(app).get(url)).status }).toEqual({ url, status: 200 });

    expect((await request(app).post(`/hook/${a.slug}`).send({ ok: 1 })).status).toBe(200);
    expect((await request(app).post(`/api/bins/${a.slug}/test-webhook`).send({})).status).toBe(201);
  });

  it('the public bin view never exposes the token hash, secret, vars or rule targets', async () => {
    const res = await request(app).get(`/api/bins/${a.slug}`);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/manageTokenHash|example\.com/);
    expect(res.body.bin).not.toHaveProperty('rules');
    expect(res.body.bin).not.toHaveProperty('vars');
  });

  it('a request id from bin A cannot be read through bin B (curl and diff check the slug)', async () => {
    const curl = await request(app).get(`/api/requests/${reqId}/curl?bin=${b.slug}`);
    expect(curl.status).toBe(404);
    const diff = await request(app).get(`/api/requests/diff?bin=${b.slug}&a=${reqId}&b=${reqId}`);
    expect(diff.status).toBe(404);
  });
});
