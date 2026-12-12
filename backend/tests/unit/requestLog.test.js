import { Writable } from 'node:stream';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { createHttpLogger, requestLogLevel } from '../../src/lib/requestLog.js';

/** A tiny app behind the real request logger, writing JSON lines into an array. */
function appWithCapturedLogs() {
  const lines = [];
  const sink = new Writable({
    write(chunk, _enc, done) {
      lines.push(JSON.parse(chunk));
      done();
    },
  });
  const app = express();
  app.use(createHttpLogger(pino({ level: 'trace' }, sink)));
  app.get('/api/bins/abc/requests', (req, res) => res.json({ items: [] }));
  app.post('/hook/abc', (req, res) => res.send('ok'));
  app.get('/api/missing', (req, res) => res.status(404).json({}));
  app.get('/api/boom', (req, res) => res.status(500).json({}));
  return { app, lines };
}

const LEVEL = { debug: 20, info: 30, warn: 40, error: 50 };

describe('request logging', () => {
  it('logs one short message per request, without headers', async () => {
    const { app, lines } = appWithCapturedLogs();
    await request(app).post('/hook/abc').set('x-manage-token', 'secret-token').send('hi');

    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line.msg).toMatch(/^POST \/hook\/abc 200 \d+ms$/);
    expect(line.req).toEqual({ id: expect.anything(), method: 'POST', url: '/hook/abc' });
    expect(line.res).toEqual({ statusCode: 200 });
    expect(JSON.stringify(lines)).not.toMatch(/secret-token|user-agent|headers/);
  });

  it('logs successful API reads (UI polling) at debug, webhooks at info', async () => {
    const { app, lines } = appWithCapturedLogs();
    await request(app).get('/api/bins/abc/requests');
    await request(app).post('/hook/abc');
    expect(lines.map((l) => l.level)).toEqual([LEVEL.debug, LEVEL.info]);
  });

  it('logs client errors at warn and server errors at error', async () => {
    const { app, lines } = appWithCapturedLogs();
    await request(app).get('/api/missing');
    await request(app).get('/api/boom');
    expect(lines.map((l) => l.level)).toEqual([LEVEL.warn, LEVEL.error]);
    expect(lines[1].msg).toMatch(/^GET \/api\/boom 500 \d+ms$/);
  });
});

describe('requestLogLevel', () => {
  const req = (method, originalUrl) => ({ method, originalUrl });
  it.each([
    [req('GET', '/api/bins/x'), { statusCode: 304 }, undefined, 'debug'],
    [req('POST', '/api/bins'), { statusCode: 201 }, undefined, 'info'],
    [req('GET', '/hook/x'), { statusCode: 200 }, undefined, 'info'],
    [req('GET', '/api/x'), { statusCode: 404 }, undefined, 'warn'],
    [req('GET', '/api/x'), { statusCode: 200 }, new Error('x'), 'error'],
  ])('%o %o -> %s', (r, res, err, level) => {
    expect(requestLogLevel(r, res, err)).toBe(level);
  });
});
