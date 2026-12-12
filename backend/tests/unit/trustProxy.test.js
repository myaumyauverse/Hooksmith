// Proves the hop count chosen for Render against the X-Forwarded-For chain a live deploy received:
// <caller-written>, <real client>, <Cloudflare>, <Render load balancer>, then the socket peer.
import express from 'express';
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';

const RENDER_XFF = '6.6.6.6, 103.118.169.228, 162.158.59.151, 10.27.69.11';

const ipWith = async (hops) => {
  const app = express();
  if (hops > 0) app.set('trust proxy', hops);
  app.get('/', (req, res) => res.send(req.ip));
  return (await request(app).get('/').set('X-Forwarded-For', RENDER_XFF)).text;
};

describe('trust proxy hop count on Render', () => {
  it('3 hops gives the real client, not the address the caller wrote', async () => {
    expect(await ipWith(3)).toBe('103.118.169.228');
  });

  it('1 hop (the old setting) gives Render’s internal address', async () => {
    expect(await ipWith(1)).toBe('10.27.69.11');
  });

  it('0 ignores the header entirely', async () => {
    expect(await ipWith(0)).not.toContain('103.118.169.228');
  });
});
