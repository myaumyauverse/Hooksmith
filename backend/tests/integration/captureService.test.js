import { describe, it, expect } from '@jest/globals';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { captureRequest, pruneBin } from '../../src/services/captureService.js';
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

describe('per-bin request cap', () => {
  it('keeps only the newest maxRequests requests', async () => {
    const bin = await makeBin({ retention: { maxRequests: 10 } });
    for (let i = 0; i < 12; i += 1) await captureRequest(bin, incoming());
    const seqs = (await CapturedRequest.find().sort({ seq: 1 })).map((r) => r.seq);
    expect(seqs).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('never prunes pinned requests and does not count them', async () => {
    const bin = await makeBin({ retention: { maxRequests: 10 } });
    for (let i = 0; i < 10; i += 1) await captureRequest(bin, incoming());
    await CapturedRequest.updateOne({ seq: 1 }, { pinned: true });
    for (let i = 0; i < 3; i += 1) await captureRequest(bin, incoming());

    const docs = await CapturedRequest.find().sort({ seq: 1 });
    expect(docs.map((r) => r.seq)).toEqual([1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(docs.filter((r) => !r.pinned)).toHaveLength(10);
  });

  it('does nothing when the bin is under its cap', async () => {
    await makeBin();
    expect(await pruneBin('cap00001', 10)).toBe(0);
  });

  it('only touches the given bin', async () => {
    const bin = await makeBin({ retention: { maxRequests: 10 } });
    const other = await Bin.create({ slug: 'cap00002', manageTokenHash: 'x' });
    for (let i = 0; i < 12; i += 1) await captureRequest(other, incoming());
    for (let i = 0; i < 12; i += 1) await captureRequest(bin, incoming());
    expect(await CapturedRequest.countDocuments({ binSlug: 'cap00002' })).toBe(12);
    expect(await CapturedRequest.countDocuments({ binSlug: 'cap00001' })).toBe(10);
  });
});

describe('bin deleted between lookup and capture', () => {
  it('rejects with 404 BIN_NOT_FOUND instead of crashing, and stores nothing', async () => {
    const bin = await makeBin();
    await Bin.deleteOne({ _id: bin._id }); // TTL sweep or DELETE after loadBin found the bin
    await expect(captureRequest(bin, incoming())).rejects.toMatchObject({
      statusCode: 404,
      code: 'BIN_NOT_FOUND',
    });
    expect(await CapturedRequest.countDocuments()).toBe(0);
  });
});
