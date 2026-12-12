// Why: HTTP glue for a bin's live stream (Server-Sent Events). The bin is looked up before any stream
// header is sent, so a missing bin is an ordinary 404 JSON error and EventSource stops retrying.
import { findActiveBin } from '../services/binService.js';
import * as streamService from '../services/streamService.js';
import { parseLastEventId } from '../lib/sse.js';

export async function streamRequests(req, res) {
  const bin = await findActiveBin(req.params.slug);
  const lastEventId = parseLastEventId(req.get('last-event-id'), req.query.lastEventId);

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    // no-transform: a compressing proxy would otherwise buffer events until a chunk fills up.
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // nginx buffers proxied responses by default; this turns that off for this response only.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const stream = streamService.openStream(
    bin.slug,
    { write: (text) => res.write(text), end: () => res.end() },
    { lastEventId },
  );
  // res 'close' fires when the caller hangs up (or after end); this releases the listener and timer.
  res.on('close', stream.close);
}
