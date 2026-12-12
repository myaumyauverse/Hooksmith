import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../../src/app.js';
import { Job } from '../../src/models/Job.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const oid = () => new mongoose.Types.ObjectId();

describe('jobs list and dead-letter retry API', () => {
  it('requires manage token and filters jobs by status', async () => {
    const { slug, manageToken } = await createTestBin();
    const deadJob = await Job.create({
      binSlug: slug,
      requestId: oid(),
      ruleId: 'r1',
      ruleName: 'Forward failed',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com/hook' },
      status: 'dead',
      attempts: 4,
      maxRetries: 3,
      lastError: 'ECONNREFUSED',
    });
    await Job.create({
      binSlug: slug,
      requestId: oid(),
      ruleId: 'r1',
      ruleName: 'Forward ok',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com/hook' },
      status: 'done',
      attempts: 1,
      maxRetries: 3,
      result: { ok: true, status: 200 },
    });

    expect((await request(app).get(`/api/bins/${slug}/jobs`)).status).toBe(401);
    expect((await request(app).post(`/api/jobs/${deadJob._id}/retry`)).status).toBe(401);

    const listDead = await request(app)
      .get(`/api/bins/${slug}/jobs?status=dead`)
      .set('X-Manage-Token', manageToken);
    expect(listDead.status).toBe(200);
    expect(listDead.body.jobs).toHaveLength(1);
    expect(listDead.body.jobs[0].status).toBe('dead');
    expect(listDead.body.jobs[0].lastError).toBe('ECONNREFUSED');

    const retried = await request(app)
      .post(`/api/jobs/${deadJob._id}/retry`)
      .set('X-Manage-Token', manageToken);
    expect(retried.status).toBe(200);
    expect(retried.body.job.status).toBe('pending');
    expect(retried.body.job.attempts).toBe(0);
    expect(retried.body.job.lastError).toBeNull();

    // Retrying a pending/done job returns 409
    const secondRetry = await request(app)
      .post(`/api/jobs/${deadJob._id}/retry`)
      .set('X-Manage-Token', manageToken);
    expect(secondRetry.status).toBe(409);
    expect(secondRetry.body.error.code).toBe('JOB_NOT_RETRYABLE');
  });
});
