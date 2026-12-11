// Why: HTTP glue for /api/bins. Validation happens in middleware, logic in binService.
import * as binService from '../services/binService.js';

export async function createBin(req, res) {
  res.status(201).json(await binService.createBin(req.body));
}

export async function getBin(req, res) {
  res.json({ bin: await binService.getPublicBin(req.params.slug) });
}
