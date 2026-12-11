// Why: "Send test webhook" without making an HTTP call. The sample is handed straight to captureService,
// the same path a real hit takes, so it is stored and listed exactly like one. No outbound request means
// no SSRF surface, and nothing here needs safeFetch (which arrives in M8). Rule evaluation and SSE join
// captureService later, so test webhooks pick them up for free.
import { buildSample } from '../lib/samplePayloads.js';
import { captureRequest } from './captureService.js';
import { findActiveBin } from './binService.js';
import { toPublicRequest } from './requestService.js';

/** @returns {Promise<object>} the captured request in API shape */
export async function sendTestWebhook(slug, preset) {
  const bin = await findActiveBin(slug);
  const sample = buildSample(preset);
  const saved = await captureRequest(bin, {
    method: sample.method,
    path: sample.path,
    fullUrl: `/hook/${bin.slug}${sample.path}`,
    query: {},
    headers: sample.headers,
    body: Buffer.from(sample.body),
  });
  return toPublicRequest(saved.toObject({ versionKey: false }));
}
