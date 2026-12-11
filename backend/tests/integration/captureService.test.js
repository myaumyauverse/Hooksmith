import { describe, it, expect } from '@jest/globals';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { captureRequest } from '../../src/services/captureService.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

const makeBin = (overrides = {}) =>
  Bin.create({ slug: 'cap00001', manageTokenHash: 'x', ...overrides });

const incoming = (overrides = {}) => ({
  method: 'POST',
  path: '/',
  fullUrl: '/hook/cap00001',
  query: {},
  headers: { 'content-type': 'application/json', 'user-agent': 'jest' },
  ip: '127.0.0.1',
  body: Buffer.from('{"event":"paid"}'),
  ...overrides,
});

describe('captureRequest', () => {
  it('stores the request with parsed body, headers and the bin response status', async () => {
    const bin = await makeBin({ response: { status: 202 } });
    const saved = await captureRequest(bin, incoming());
    expect(saved).toMatchObject({
      binSlug: 'cap00001',
      seq: 1,
      method: 'POST',
      contentType: 'application/json',
      rawBody: '{"event":"paid"}',
      parsedBody: { event: 'paid' },
      sizeBytes: 16,
      userAgent: 'jest',
      responseStatus: 202,
    });
  });

  it('keeps malformed bodies raw', async () => {
    const bin = await makeBin();
    const saved = await captureRequest(bin, incoming({ body: Buffer.from('{bad json') }));
    expect(saved.rawBody).toBe('{bad json');
    expect(saved.parsedBody).toBeNull();
  });

  it('stores the sub-path and query string', async () => {
    const bin = await makeBin();
    const saved = await captureRequest(
      bin,
      incoming({ method: 'GET', path: '/a/b', query: { x: '1' }, body: undefined }),
    );
    expect(saved).toMatchObject({ path: '/a/b', query: { x: '1' }, rawBody: '', sizeBytes: 0 });
  });

  it('gives each request the next seq and counts it on the bin', async () => {
    const bin = await makeBin();
    await captureRequest(bin, incoming());
    const second = await captureRequest(bin, incoming());
    expect(second.seq).toBe(2);
    expect((await Bin.findById(bin._id)).requestCount).toBe(2);
  });

  it('never assigns the same seq to concurrent requests', async () => {
    const bin = await makeBin();
    await Promise.all(Array.from({ length: 25 }, () => captureRequest(bin, incoming())));
    const seqs = (await CapturedRequest.find({ binSlug: 'cap00001' })).map((r) => r.seq);
    expect(seqs.sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it('still captures JSON whose keys MongoDB may dislike', async () => {
    const bin = await makeBin();
    const body = Buffer.from('{"a.b":1,"$where":"x","nested":{"$gt":1}}');
    const saved = await captureRequest(bin, incoming({ body }));
    expect(saved.rawBody).toBe(body.toString());
    expect(await CapturedRequest.countDocuments()).toBe(1);
  });
});
