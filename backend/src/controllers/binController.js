// Why: HTTP glue for /api/bins. Validation happens in middleware, logic in binService.
import * as binService from '../services/binService.js';
import * as testWebhookService from '../services/testWebhookService.js';

export async function createBin(req, res) {
  res.status(201).json(await binService.createBin(req.body));
}

export async function getBin(req, res) {
  res.json({ bin: await binService.getPublicBin(req.params.slug) });
}

export async function updateBin(req, res) {
  res.json({ bin: await binService.updateBin(req.params.slug, req.body) });
}

export async function deleteBin(req, res) {
  res.json(await binService.deleteBin(req.params.slug));
}

/** Reached only after requireManageToken accepted the token. */
export function checkManageToken(req, res) {
  res.set('Cache-Control', 'no-store').status(204).end();
}

export async function sendTestWebhook(req, res) {
  const request = await testWebhookService.sendTestWebhook(req.params.slug, req.body.preset);
  res.status(201).json({ request });
}
