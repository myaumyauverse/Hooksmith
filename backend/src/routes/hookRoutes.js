// Why: the public catcher, ALL /hook/:slug and /hook/:slug/*. It reads the body as raw bytes (any
// content type) so nothing is lost or rejected by a parser; parseBody decides what it means later.
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { findActiveBin } from '../services/binService.js';
import * as hookController from '../controllers/hookController.js';

export const hookRoutes = Router();

// Look the bin up before reading the body, so unknown bins get a fast 404 without buffering 1MB.
const loadBin = asyncHandler(async (req, res, next) => {
  res.locals.bin = await findActiveBin(req.params.slug);
  next();
});

const rawBody = express.raw({ type: () => true, limit: env.BODY_LIMIT_BYTES });

hookRoutes.all(['/:slug', '/:slug/*'], loadBin, rawBody, asyncHandler(hookController.catchHook));
