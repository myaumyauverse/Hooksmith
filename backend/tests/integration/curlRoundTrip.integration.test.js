// End to end for M9: a signed webhook -> "Copy as cURL" -> the real curl binary sends it again ->
// the copy is byte-identical, its signature still verifies, and the diff of the two shows no body
// change. Skipped when curl is not installed.
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { DEMO_SIGNING_SECRET } from '../../src/lib/samplePayloads.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const run = promisify(execFile);
const hasCurl = (() => {
  try {
    execFileSync('curl', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

let server;
let baseUrl;

beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const listItems = async (slug) => (await request(app).get(`/api/bins/${slug}/requests`)).body.items;

/** Runs a generated command in /bin/sh, pointed at the test server instead of PUBLIC_BASE_URL. */
const runCurl = (command) =>
  run('/bin/sh', ['-c', `${command.replaceAll(env.PUBLIC_BASE_URL, baseUrl)} -s -o /dev/null`]);

describe.each([hasCurl ? 'with curl' : 'skipped'])('cURL round trip (%s)', () => {
  const maybe = hasCurl ? it : it.skip;

  maybe('re-sends a signed webhook byte for byte, and its signature still verifies', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ signature: { enabled: true, secret: DEMO_SIGNING_SECRET } });
    await request(app).post(`/api/bins/${slug}/test-webhook`).send({ preset: 'github' });
    const [original] = await listItems(slug);

    const { curl } = (await request(app).get(`/api/requests/${original.id}/curl?bin=${slug}`)).body;
    await runCurl(curl);

    const [copy] = await listItems(slug);
    expect(copy.seq).toBe(original.seq + 1);
    expect(copy.rawBody).toBe(original.rawBody);
    expect(copy.headers['x-hub-signature-256']).toBe(original.headers['x-hub-signature-256']);
    expect(copy.signature).toMatchObject({ checked: true, valid: true, scheme: 'github' });

    const diff = await request(app).get(
      `/api/requests/diff?bin=${slug}&a=${original.id}&b=${copy.id}`,
    );
    expect(diff.body.changed).toEqual([]);
    expect(diff.body.added).toEqual([]);
    expect(diff.body.removed).toEqual([]);
    // curl sends its own user-agent and accept; the provider headers come through unchanged.
    const headerChanges = [
      ...diff.body.headerDiff.changed,
      ...diff.body.headerDiff.added,
      ...diff.body.headerDiff.removed,
    ].map((e) => e.path);
    expect(headerChanges).not.toContain('x-hub-signature-256');
    expect(headerChanges).not.toContain('x-github-event');
  });

  maybe('re-sends a binary body exactly', async () => {
    const { slug } = await createTestBin();
    const bytes = Buffer.from([0, 1, 2, 0xff, 0xfe, 0x27, 0x0a, 0x24]);
    await request(app)
      .put(`/hook/${slug}/upload`)
      .set('content-type', 'application/octet-stream')
      .send(bytes);
    const [original] = await listItems(slug);
    expect(original.isBinary).toBe(true);

    const { curl } = (await request(app).get(`/api/requests/${original.id}/curl?bin=${slug}`)).body;
    await runCurl(curl);

    const copy = await CapturedRequest.findOne({ binSlug: slug, seq: original.seq + 1 }).lean();
    expect(copy.method).toBe('PUT');
    expect(copy.path).toBe('/upload');
    expect(Buffer.from(copy.rawBody, 'base64')).toEqual(bytes);
  });
});
