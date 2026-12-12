// Why: the live stream needs a real listening server (Supertest waits for a response to end, and an SSE
// response never ends), so these tests read the raw stream with node:http and parse events themselves.
import http from 'node:http';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { captureRequest, nextSeq, storeRequest } from '../../src/services/captureService.js';
import { closeAllStreams, openStream, streamCount } from '../../src/services/streamService.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

let server;
let port;

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

afterAll(async () => {
  closeAllStreams();
  await new Promise((resolve) => server.close(resolve));
});

/** Parses SSE text into events; comments are kept as { comment } so heartbeats can be seen. */
function parseEvents(text) {
  const events = [];
  for (const block of text.split('\n\n')) {
    if (!block) continue;
    const event = {};
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) event.comment = line.slice(1).trim();
      else {
        const i = line.indexOf(':');
        const field = line.slice(0, i);
        const value = line.slice(i + 2);
        event[field] =
          field === 'data' && event.data !== undefined ? `${event.data}\n${value}` : value;
      }
    }
    if (event.data !== undefined) event.data = JSON.parse(event.data);
    events.push(event);
  }
  return events;
}

/** Opens a stream. Resolves once headers arrive; events() returns what was received so far. */
function connect(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        text += chunk;
      });
      const ended = new Promise((r) => res.on('end', r));
      const events = () => parseEvents(text.slice(0, text.lastIndexOf('\n\n') + 2));
      const requests = () => events().filter((e) => e.event === 'request');
      async function waitFor(predicate, timeoutMs = 2000) {
        const start = Date.now();
        while (!predicate(events())) {
          if (Date.now() - start > timeoutMs) {
            throw new Error(`Timed out waiting for events; got: ${JSON.stringify(events())}`);
          }
          await new Promise((r) => setTimeout(r, 10));
        }
        return events();
      }
      resolve({ res, events, requests, waitFor, ended, close: () => req.destroy() });
    });
    req.on('error', reject);
  });
}

async function waitUntil(check, timeoutMs = 2000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const hit = (slug, body) =>
  request(app).post(`/hook/${slug}`).set('content-type', 'application/json').send(body);

describe('GET /api/bins/:slug/stream', () => {
  it('answers with event-stream headers and a retry hint', async () => {
    const { slug } = await createTestBin();
    const stream = await connect(`/api/bins/${slug}/stream`);
    expect(stream.res.statusCode).toBe(200);
    expect(stream.res.headers['content-type']).toMatch(/^text\/event-stream/);
    expect(stream.res.headers['cache-control']).toBe('no-cache, no-transform');
    expect(stream.res.headers['x-accel-buffering']).toBe('no');
    await stream.waitFor((events) => events.some((e) => e.retry === '3000'));
    stream.close();
  });

  it('returns a 404 JSON error for an unknown bin', async () => {
    const res = await request(app).get('/api/bins/nope0000/stream');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('BIN_NOT_FOUND');
  });

  it('pushes a captured webhook as a request event whose id is its seq', async () => {
    const { slug } = await createTestBin();
    const stream = await connect(`/api/bins/${slug}/stream`);
    await waitUntil(() => streamCount(slug) === 1);

    await hit(slug, { hello: 'world' });
    const [event] = (await stream.waitFor((ev) => ev.some((e) => e.event === 'request'))).filter(
      (e) => e.event === 'request',
    );
    expect(event.id).toBe('1');
    expect(event.data).toMatchObject({ seq: 1, method: 'POST', parsedBody: { hello: 'world' } });
    expect(event.data).toHaveProperty('id');
    expect(event.data).not.toHaveProperty('_id');
    stream.close();
  });

  it('only sends events of its own bin', async () => {
    const a = await createTestBin();
    const b = await createTestBin();
    const stream = await connect(`/api/bins/${a.slug}/stream`);
    await waitUntil(() => streamCount(a.slug) === 1);
    await hit(b.slug, { other: true });
    await hit(a.slug, { mine: true });
    await stream.waitFor((ev) => ev.some((e) => e.event === 'request'));
    expect(stream.requests().map((e) => e.data.parsedBody)).toEqual([{ mine: true }]);
    stream.close();
  });

  it('sends test webhooks and a cleared event', async () => {
    const { slug, manageToken } = await createTestBin();
    const stream = await connect(`/api/bins/${slug}/stream`);
    await waitUntil(() => streamCount(slug) === 1);

    await request(app).post(`/api/bins/${slug}/test-webhook`).send({ preset: 'github' });
    await request(app).delete(`/api/bins/${slug}/requests`).set('x-manage-token', manageToken);
    const events = await stream.waitFor((ev) => ev.some((e) => e.event === 'cleared'));
    const kinds = events.filter((e) => e.event).map((e) => e.event);
    expect(kinds).toEqual(['request', 'cleared']);
    const cleared = events.find((e) => e.event === 'cleared');
    expect(cleared.id).toBeUndefined();
    expect(cleared.data).toEqual({ deleted: 1 });
    stream.close();
  });

  it('removes the listener when the client disconnects', async () => {
    const { slug } = await createTestBin();
    const stream = await connect(`/api/bins/${slug}/stream`);
    await waitUntil(() => streamCount(slug) === 1);
    stream.close();
    await waitUntil(() => streamCount(slug) === 0);
    // Capturing after the hang-up must still work.
    expect((await hit(slug, { after: true })).status).toBe(200);
  });

  it('closeAllStreams ends open streams (graceful shutdown)', async () => {
    const { slug } = await createTestBin();
    const stream = await connect(`/api/bins/${slug}/stream`);
    await waitUntil(() => streamCount(slug) === 1);
    closeAllStreams();
    await stream.ended;
    expect(streamCount(slug)).toBe(0);
  });

  describe('resume with Last-Event-ID', () => {
    it('replays requests after the id, starting a few seqs earlier, oldest first', async () => {
      const { slug } = await createTestBin();
      await captureMany(slug, 15);
      const stream = await connect(`/api/bins/${slug}/stream`, { 'Last-Event-ID': '12' });
      await stream.waitFor((ev) => ev.filter((e) => e.event === 'request').length === 13);
      // 12 - REPLAY_OVERLAP(10) = 2, so seq 3..15 are sent; the client drops the ones it has.
      expect(stream.requests().map((e) => Number(e.id))).toEqual([
        3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
      ]);
      stream.close();
    });

    it('accepts the id as a query parameter for the first connect', async () => {
      const { slug } = await createTestBin();
      await captureMany(slug, 3);
      const stream = await connect(`/api/bins/${slug}/stream?lastEventId=0`);
      await stream.waitFor((ev) => ev.filter((e) => e.event === 'request').length === 3);
      expect(stream.requests().map((e) => e.data.seq)).toEqual([1, 2, 3]);
      stream.close();
    });

    it('the header wins over the query parameter', async () => {
      const { slug } = await createTestBin();
      await captureMany(slug, 12);
      const stream = await connect(`/api/bins/${slug}/stream?lastEventId=0`, {
        'Last-Event-ID': '12',
      });
      await stream.waitFor((ev) => ev.filter((e) => e.event === 'request').length === 10);
      expect(stream.requests()[0].data.seq).toBe(3);
      stream.close();
    });

    it('replays more than one batch', async () => {
      const { slug } = await createTestBin();
      await captureMany(slug, 230);
      const stream = await connect(`/api/bins/${slug}/stream?lastEventId=0`);
      await stream.waitFor((ev) => ev.filter((e) => e.event === 'request').length === 230, 5000);
      const seqs = stream.requests().map((e) => e.data.seq);
      expect(seqs).toEqual(Array.from({ length: 230 }, (_, i) => i + 1));
    });

    it('without an id, sends only live events', async () => {
      const { slug } = await createTestBin();
      await captureMany(slug, 2);
      const stream = await connect(`/api/bins/${slug}/stream`);
      await waitUntil(() => streamCount(slug) === 1);
      await captureMany(slug, 1);
      await stream.waitFor((ev) => ev.some((e) => e.event === 'request'));
      expect(stream.requests().map((e) => e.data.seq)).toEqual([3]);
      stream.close();
    });

    it('finds a request that was saved out of seq order (the overlap window)', async () => {
      const { slug } = await createTestBin();
      const bin = await Bin.findOne({ slug });
      const incoming = { method: 'POST', path: '/', fullUrl: `/hook/${slug}`, headers: {} };
      // Two simultaneous hits: seq 1 and 2 are taken, but 2 is saved first.
      const first = await nextSeq(bin._id);
      const second = await nextSeq(bin._id);
      await storeRequest(bin, incoming, second.seq);
      // The client saw seq 2 and disconnected before seq 1 was saved.
      await storeRequest(bin, incoming, first.seq);
      const stream = await connect(`/api/bins/${slug}/stream`, { 'Last-Event-ID': '2' });
      await stream.waitFor((ev) => ev.filter((e) => e.event === 'request').length === 2);
      expect(stream.requests().map((e) => e.data.seq)).toEqual([1, 2]);
      stream.close();
    });
  });
});

describe('streamService.openStream', () => {
  const sink = () => {
    const out = { text: '', ended: false };
    out.write = (t) => {
      out.text += t;
    };
    out.end = () => {
      out.ended = true;
    };
    return out;
  };

  it('holds live events during the replay, then sends them once without duplicates', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 2);
    const bin = await Bin.findOne({ slug });
    const out = sink();
    const stream = openStream(slug, out, { lastEventId: 0 });
    // Captured while the replay query is in flight: may be in the replay, the held events, or both.
    await captureRequest(bin, { method: 'POST', path: '/', fullUrl: '/', headers: {} });
    await stream.ready;
    const seqs = parseEvents(out.text)
      .filter((e) => e.event === 'request')
      .map((e) => e.data.seq);
    expect(seqs).toEqual([1, 2, 3]);
    stream.close();
  });

  it('writes a heartbeat comment on the interval', async () => {
    const { slug } = await createTestBin();
    const out = sink();
    const stream = openStream(slug, out, { heartbeatMs: 20 });
    await stream.ready;
    await waitUntil(() => out.text.includes(': ping\n\n'));
    stream.close();
  });

  it('close is idempotent, ends the sink, stops the heartbeat and writes nothing after', async () => {
    const { slug } = await createTestBin();
    const out = sink();
    const stream = openStream(slug, out, { heartbeatMs: 10 });
    await stream.ready;
    stream.close();
    stream.close();
    expect(out.ended).toBe(true);
    expect(streamCount(slug)).toBe(0);
    const length = out.text.length;
    await captureMany(slug, 1);
    await new Promise((r) => setTimeout(r, 40));
    expect(out.text).toHaveLength(length);
  });

  it('a stream closed during the replay writes nothing more', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 3);
    const out = sink();
    const stream = openStream(slug, out, { lastEventId: 0 });
    stream.close();
    await stream.ready;
    expect(out.text).toBe('retry: 3000\n\n');
  });
});
