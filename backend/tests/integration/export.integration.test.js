import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { captureRequest } from '../../src/services/captureService.js';
import { useTestDB } from '../helpers/testApp.js';
import { captureMany, createTestBin } from '../helpers/factories.js';

useTestDB();

const get = (url) =>
  request(app)
    .get(url)
    .buffer(true)
    .parse((res, cb) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => cb(null, text));
    });

describe('GET /api/bins/:slug/export', () => {
  it('exports JSON as an attachment, newest first, free and without a token', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 3);
    const res = await get(`/api/bins/${slug}/export?format=json`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-disposition']).toMatch(
      new RegExp(`attachment; filename="hooksmith-${slug}-.*\\.json"`),
    );
    const items = JSON.parse(res.body);
    expect(items.map((r) => r.seq)).toEqual([3, 2, 1]);
    expect(items[0]).toHaveProperty('id');
    expect(items[0]).not.toHaveProperty('_id');
  });

  it('exports an empty bin as valid JSON and HAR', async () => {
    const { slug } = await createTestBin();
    expect(JSON.parse((await get(`/api/bins/${slug}/export`)).body)).toEqual([]);
    const har = JSON.parse((await get(`/api/bins/${slug}/export?format=har`)).body);
    expect(har.log).toMatchObject({ version: '1.2', entries: [] });
  });

  it('exports CSV with formula injection neutralised', async () => {
    const { slug } = await createTestBin();
    const bin = await Bin.findOne({ slug });
    await captureRequest(bin, {
      method: 'POST',
      path: '/x',
      fullUrl: `/hook/${slug}/x`,
      query: {},
      headers: { 'content-type': 'text/plain', 'user-agent': '=cmd|calc' },
      body: Buffer.from('=HYPERLINK("http://evil")'),
    });
    const res = await get(`/api/bins/${slug}/export?format=csv`);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    const [header, row] = res.body.replace('﻿', '').split('\r\n');
    expect(header.split(',')[0]).toBe('seq');
    expect(row).toContain(",'=cmd|calc,");
    expect(row).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });

  it('exports HAR entries with the full hook URL', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 2);
    const har = JSON.parse((await get(`/api/bins/${slug}/export?format=har`)).body);
    expect(har.log.creator.name).toBe('Hooksmith');
    expect(har.log.entries).toHaveLength(2);
    expect(har.log.entries[0].request).toMatchObject({ method: 'POST' });
    expect(har.log.entries[0].request.url).toMatch(new RegExp(`/hook/${slug}$`));
    expect(har.log.entries[0].request.postData.text).toBe('{"n":2}');
  });

  it('applies the same filters as the list', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 4);
    const res = await get(`/api/bins/${slug}/export?sort=asc&q=%22n%22:3`);
    expect(JSON.parse(res.body).map((r) => r.seq)).toEqual([3]);
  });

  it('rejects an unknown format and an unknown bin', async () => {
    const { slug } = await createTestBin();
    expect((await request(app).get(`/api/bins/${slug}/export?format=xml`)).status).toBe(400);
    expect((await request(app).get('/api/bins/nope-nope/export')).status).toBe(404);
  });
});
