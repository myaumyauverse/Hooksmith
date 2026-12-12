// Why: standalone dev seed script creating a demo bin, sample signed requests, and one starter rule.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { env } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { buildSample, PRESET_NAMES } from '../src/lib/samplePayloads.js';
import { createBin, findActiveBin } from '../src/services/binService.js';
import { captureRequest } from '../src/services/captureService.js';
import { createRule } from '../src/services/ruleService.js';

/**
 * Prevents seeding production databases cleanly before touching MongoDB.
 */
export function assertSeedAllowed(nodeEnv) {
  if (nodeEnv === 'production') {
    throw new Error('Refusing to run seed script when NODE_ENV=production');
  }
}

/**
 * Populates one demo bin with signed sample webhooks (Stripe, GitHub, Razorpay) and one rule.
 */
export async function seedDemoBin({
  frontendBase = env.CORS_ORIGIN,
  name = 'Hooksmith Demo Bin',
} = {}) {
  const { bin, manageToken } = await createBin({ name });

  await createRule(bin.slug, {
    name: 'Return 500 on payment failures',
    enabled: true,
    match: 'all',
    conditions: [{ path: 'body.type', op: 'eq', value: 'invoice.payment_failed' }],
    actions: [
      {
        type: 'respond',
        status: 500,
        contentType: 'application/json',
        body: '{"ok":false,"seededRule":true}',
      },
    ],
  });

  const activeBin = await findActiveBin(bin.slug);
  const presets = [...PRESET_NAMES];
  for (const preset of presets) {
    const sample = buildSample(preset);
    await captureRequest(activeBin, {
      method: sample.method,
      path: sample.path,
      fullUrl: `/hook/${bin.slug}${sample.path}`,
      query: {},
      headers: sample.headers,
      body: Buffer.from(sample.body),
    });
  }

  const base = String(frontendBase).replace(/\/+$/, '');
  return {
    slug: bin.slug,
    manageToken,
    samples: presets,
    rulesCount: 1,
    url: `${base}/b/${bin.slug}#manage=${manageToken}`,
  };
}

async function runSeed() {
  assertSeedAllowed(env.NODE_ENV);
  await connectDB();
  try {
    const result = await seedDemoBin();
    console.log('Seeded Hooksmith demo bin:');
    console.log(`  Slug:         ${result.slug}`);
    console.log(`  Manage token: ${result.manageToken}`);
    console.log(`  Samples:      ${result.samples.length} (${result.samples.join(', ')})`);
    console.log(`  Rules:        ${result.rulesCount}`);
    console.log(`  URL:          ${result.url}`);
  } finally {
    await disconnectDB();
  }
}

const isMain =
  Boolean(process.argv[1]) && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;

if (isMain) {
  runSeed().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
