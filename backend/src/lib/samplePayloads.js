// Why: sample webhooks in the shape real providers send, for the "Send test webhook" button. Bodies and
// headers follow each provider's public docs; ids are random and clearly test-only. Each sample is signed
// with DEMO_SIGNING_SECRET using that provider's scheme, so signature verification can be demoed on them.
import crypto from 'node:crypto';

export const DEMO_SIGNING_SECRET = 'whsec_hooksmith_demo';

const hmacHex = (data) =>
  crypto.createHmac('sha256', DEMO_SIGNING_SECRET).update(data).digest('hex');
const randomId = (bytes = 12) => crypto.randomBytes(bytes).toString('hex');

const PRESETS = {
  stripe(now) {
    const created = Math.floor(now.getTime() / 1000);
    const body = JSON.stringify({
      id: `evt_test_${randomId()}`,
      object: 'event',
      api_version: '2024-06-20',
      created,
      type: 'payment_intent.succeeded',
      livemode: false,
      data: {
        object: {
          id: `pi_test_${randomId()}`,
          object: 'payment_intent',
          amount: 4200,
          currency: 'usd',
          status: 'succeeded',
          metadata: { order_id: 'order_1001' },
        },
      },
    });
    return {
      body,
      headers: {
        'user-agent': 'Stripe/1.0 (+https://stripe.com/docs/webhooks)',
        'stripe-signature': `t=${created},v1=${hmacHex(`${created}.${body}`)}`,
      },
    };
  },

  github(now) {
    const body = JSON.stringify({
      ref: 'refs/heads/main',
      before: randomId(20),
      after: randomId(20),
      repository: { id: 1, name: 'demo-repo', full_name: 'hooksmith/demo-repo', private: false },
      pusher: { name: 'octo-demo', email: 'octo-demo@example.com' },
      head_commit: {
        id: randomId(20),
        message: 'Fix typo in README',
        timestamp: now.toISOString(),
      },
    });
    return {
      body,
      headers: {
        'user-agent': 'GitHub-Hookshot/hooksmith',
        'x-github-event': 'push',
        'x-github-delivery': crypto.randomUUID(),
        'x-hub-signature-256': `sha256=${hmacHex(body)}`,
      },
    };
  },

  razorpay(now) {
    const body = JSON.stringify({
      entity: 'event',
      account_id: 'acc_TestHooksmith',
      event: 'payment.captured',
      contains: ['payment'],
      created_at: Math.floor(now.getTime() / 1000),
      payload: {
        payment: {
          entity: {
            id: `pay_test_${randomId(7)}`,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    return {
      body,
      headers: {
        'user-agent': 'Razorpay-Webhook/v1',
        'x-razorpay-event-id': randomId(8),
        'x-razorpay-signature': hmacHex(body),
      },
    };
  },
};

export const PRESET_NAMES = Object.freeze(Object.keys(PRESETS));

/**
 * @param {string} name  one of PRESET_NAMES
 * @param {Date} [now]
 * @returns {{ method: 'POST', path: string, headers: Record<string,string>, body: string }}
 */
export function buildSample(name, now = new Date()) {
  if (!Object.hasOwn(PRESETS, name)) throw new Error(`Unknown preset "${name}"`);
  const { body, headers } = PRESETS[name](now);
  return {
    method: 'POST',
    path: `/${name}`,
    body,
    headers: {
      ...headers,
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(body)),
      'x-hooksmith-test': 'true',
    },
  };
}
