// Why: short, explicit setup for tests that need a bin or captured requests already in the database.
import request from 'supertest';
import { app } from '../../src/app.js';
import { captureRequest } from '../../src/services/captureService.js';
import { Bin } from '../../src/models/Bin.js';

/** Creates a bin through the real API. @returns {{ slug: string, manageToken: string, bin: object }} */
export async function createTestBin(body = {}) {
  const res = await request(app).post('/api/bins').send(body);
  if (res.status !== 201) throw new Error(`createTestBin failed: ${res.status} ${res.text}`);
  return { slug: res.body.bin.slug, manageToken: res.body.manageToken, bin: res.body.bin };
}

/** Captures n requests into the bin through captureService (seq 1..n, in order). */
export async function captureMany(slug, n) {
  const bin = await Bin.findOne({ slug });
  for (let i = 1; i <= n; i += 1) {
    await captureRequest(bin, {
      method: 'POST',
      path: '/',
      fullUrl: `/hook/${slug}`,
      query: {},
      headers: { 'content-type': 'application/json' },
      body: Buffer.from(JSON.stringify({ n: i })),
    });
  }
}
