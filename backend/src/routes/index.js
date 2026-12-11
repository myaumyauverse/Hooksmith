// Why: one place that shows every top-level route prefix. The catcher (/hook) is mounted separately
// from /api because it needs the raw request body, not express.json().
import { Router } from 'express';
import express from 'express';
import cors from 'cors';
import { env } from '../config/env.js';
import { apiRoutes } from './apiRoutes.js';
import { hookRoutes } from './hookRoutes.js';

export const routes = Router();

// The management API only serves our own frontend; bins set their own CORS policy for /hook (M5).
// 256kb covers the largest JSON we accept (a 100KB response body template plus settings).
routes.use('/api', cors({ origin: env.CORS_ORIGIN }), express.json({ limit: '256kb' }), apiRoutes);
routes.use('/hook', hookRoutes);
