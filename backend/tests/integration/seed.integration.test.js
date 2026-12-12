// Why: verifies the M13 seed script refuses production and populates a demo bin, samples, and rule.
import { assertSeedAllowed, seedDemoBin } from '../../scripts/seed.js';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { hashManageToken } from '../../src/lib/manageToken.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';

describe('seed script', () => {
  beforeAll(async () => {
    await connectDB();
  });

  afterEach(async () => {
    await Promise.all([Bin.deleteMany({}), CapturedRequest.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('refuses to run when NODE_ENV is production', () => {
    expect(() => assertSeedAllowed('production')).toThrow(/production/i);
    expect(() => assertSeedAllowed('development')).not.toThrow();
    expect(() => assertSeedAllowed('test')).not.toThrow();
  });

  it('creates a demo bin with manage token, 3 signed samples, and 1 rule', async () => {
    const res = await seedDemoBin({ frontendBase: 'http://localhost:5173/' });

    expect(res.slug).toMatch(/^[a-z0-9-]+$/);
    expect(res.manageToken).toBeTruthy();
    expect(res.url).toBe(`http://localhost:5173/b/${res.slug}#manage=${res.manageToken}`);
    expect(res.samples).toEqual(['stripe', 'github', 'razorpay']);
    expect(res.rulesCount).toBe(1);

    const bin = await Bin.findOne({ slug: res.slug }).select('+manageTokenHash').lean();
    expect(bin).toBeTruthy();
    expect(bin.manageTokenHash).toBe(hashManageToken(res.manageToken));
    expect(bin.rules).toHaveLength(1);
    expect(bin.rules[0].actions[0].type).toBe('respond');

    const captured = await CapturedRequest.find({ binSlug: res.slug }).sort({ seq: 1 }).lean();
    expect(captured).toHaveLength(3);
    expect(captured.map((r) => r.path)).toEqual(['/stripe', '/github', '/razorpay']);
  });
});
