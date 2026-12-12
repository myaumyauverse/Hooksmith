import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { searchTimeout } from '../../src/services/requestService.js';
import { AppError } from '../../src/lib/AppError.js';
import { useTestDB } from '../helpers/testApp.js';
import { captureMany, createTestBin } from '../helpers/factories.js';

useTestDB();

describe('M10 edges', () => {
  it('a templated reply cannot echo a redacted header back to the sender', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({
        response: {
          templating: true,
          body: 'auth={{request.headers.authorization}}',
          contentType: 'text/plain',
        },
        redaction: { headers: ['authorization'] },
      });
    const res = await request(app)
      .post(`/hook/${slug}`)
      .set('Authorization', 'Bearer TOPSECRET')
      .send('x');
    expect(res.status).toBe(200);
    expect(res.text).toBe('auth=[REDACTED]');
  });

  it('streams a larger export as valid JSON in order', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 120);
    const res = await request(app)
      .get(`/api/bins/${slug}/export?format=json&sort=asc`)
      .buffer(true);
    const items = JSON.parse(res.text ?? res.body.toString());
    expect(items).toHaveLength(120);
    expect(items[0].seq).toBe(1);
    expect(items.at(-1).seq).toBe(120);
  });

  it('exports only pinned requests with pinned=true', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 3);
    await CapturedRequest.updateOne({ binSlug: slug, seq: 2 }, { pinned: true });
    const res = await request(app)
      .get(`/api/bins/${slug}/export?format=csv&pinned=true`)
      .buffer(true);
    const lines = res.text.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1].startsWith('2,')).toBe(true);
  });

  it('maps a MongoDB time limit to 503 SEARCH_TIMEOUT and passes other errors through', () => {
    const mapped = searchTimeout({ code: 50, codeName: 'MaxTimeMSExpired' });
    expect(mapped).toBeInstanceOf(AppError);
    expect(mapped).toMatchObject({ statusCode: 503, code: 'SEARCH_TIMEOUT' });
    const other = new Error('x');
    expect(searchTimeout(other)).toBe(other);
  });
});
