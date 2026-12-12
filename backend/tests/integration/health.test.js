import request from 'supertest';
import mongoose from 'mongoose';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { connectDB } from '../../src/config/db.js';
import { useTestDB, testDbUri } from '../helpers/testApp.js';

useTestDB();

describe('GET /api/health', () => {
  it('returns 200 with db up when MongoDB is connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'up' });
    expect(typeof res.body.uptime).toBe('number');
  });

  it('returns 503 with db down when MongoDB is not connected', async () => {
    // Really disconnect (mongoose's readyState getter cannot be stubbed), then reconnect for later tests.
    await mongoose.disconnect();
    try {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ status: 'degraded', db: 'down' });
    } finally {
      await connectDB(testDbUri());
    }
  });
});

describe('error handling', () => {
  it('returns the JSON error shape for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /api/does-not-exist not found' },
    });
  });

  it('returns 400 INVALID_JSON for a malformed JSON body on the API', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('trust proxy', () => {
  it('is off by default, so req.ip ignores client-supplied X-Forwarded-For', () => {
    expect(app.get('trust proxy')).toBe(false);
  });
});
