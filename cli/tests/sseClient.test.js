// Why: unit tests for the CLI's zero-dependency SSE parser, seen tracker, backoff, and reconnect loop.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackoffMs,
  connectSse,
  createSeenTracker,
  createSseParser,
  FatalSseError,
} from '../src/sseClient.js';

function streamFromChunks(chunks) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('createSseParser', () => {
  it('parses id, event, multi-line data, ignores comments and tracks sticky id', () => {
    const events = [];
    const parser = createSseParser((evt) => events.push(evt));

    parser.push(': ping\n\n');
    parser.push('id: 42\r\nevent: request\r\ndata: {"a":1,\r\ndata: "b":2}\r\n\r\n');
    parser.push('data: plain\n\n');

    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { id: '42', event: 'request', data: '{"a":1,\n"b":2}' });
    assert.deepEqual(events[1], { id: '42', event: 'message', data: 'plain' });
    assert.equal(parser.getLastEventId(), '42');
  });

  it('handles chunk boundaries split across CR/LF and flushes trailing buffer', () => {
    const events = [];
    const parser = createSseParser((evt) => events.push(evt));

    parser.push('id: 7\revent: cleared\rdata: ok\r');
    parser.push('\n');
    assert.equal(events.length, 0);

    parser.flush();
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { id: '7', event: 'cleared', data: 'ok' });
  });

  it('ignores id fields containing NUL bytes per SSE spec', () => {
    const events = [];
    const parser = createSseParser((evt) => events.push(evt));
    parser.push('id: 5\n\nid: bad\0id\ndata: test\n\n');

    assert.equal(events[1].id, '5');
  });
});

describe('createSeenTracker', () => {
  it('bounds memory by evicting the oldest seen keys', () => {
    const seen = createSeenTracker(2);
    seen.add('id:1');
    seen.add('id:2');
    seen.add('id:3');

    assert.equal(seen.has('id:1'), false);
    assert.equal(seen.has('id:2'), true);
    assert.equal(seen.has('id:3'), true);
  });
});

describe('computeBackoffMs', () => {
  it('doubles exponentially up to maxDelayMs when jitter is 0', () => {
    assert.equal(computeBackoffMs(0, 100, 1000, 0), 100);
    assert.equal(computeBackoffMs(1, 100, 1000, 0), 200);
    assert.equal(computeBackoffMs(2, 100, 1000, 0), 400);
    assert.equal(computeBackoffMs(5, 100, 1000, 0), 1000);
  });
});

describe('connectSse', () => {
  it('resumes with Last-Event-ID and deduplicates replayed request events across reconnects', async () => {
    const seenHeaders = [];
    const received = [];
    const controller = new AbortController();
    let call = 0;

    const fakeFetch = async (_url, init) => {
      call += 1;
      seenHeaders.push(init.headers['Last-Event-ID'] ?? null);
      if (call === 1) {
        return new Response(streamFromChunks(['id: 1\nevent: request\ndata: {"seq":1}\n\n']), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      if (call === 2) {
        return new Response('upstream busy', { status: 503 });
      }
      // Replays id: 1 (REPLAY_OVERLAP) plus new id: 2, then stops via AbortController.
      return new Response(
        streamFromChunks([
          'id: 1\nevent: request\ndata: {"seq":1}\n\n',
          'id: 2\nevent: request\ndata: {"seq":2}\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    };

    await connectSse({
      url: 'http://localhost:5000/api/bins/demo/stream',
      fetchImpl: fakeFetch,
      signal: controller.signal,
      sleepImpl: async () => {},
      onEvent: (evt) => {
        received.push(evt);
        if (evt.id === '2') controller.abort();
      },
    });

    assert.deepEqual(seenHeaders, [null, '1', '1']);
    assert.equal(received.length, 2);
    assert.deepEqual(
      received.map((e) => e.id),
      ['1', '2'],
    );
  });

  it('throws FatalSseError immediately on 404 without retrying', async () => {
    let calls = 0;
    const fakeFetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    };

    await assert.rejects(
      () =>
        connectSse({
          url: 'http://localhost:5000/api/bins/missing/stream',
          fetchImpl: fakeFetch,
          sleepImpl: async () => {},
          onEvent: () => {},
        }),
      (err) => err instanceof FatalSseError && err.status === 404,
    );
    assert.equal(calls, 1);
  });
});
