// Why: the JSON management API under /api. Bin, request, export and stream routes are added here in later milestones.
import { Router } from 'express';
import { isDBConnected } from '../config/db.js';

export const apiRoutes = Router();

// Liveness + readiness in one: 200 only when the database is reachable, so a load balancer or
// docker healthcheck stops routing traffic to an instance that cannot store webhooks.
apiRoutes.get('/health', (req, res) => {
  const dbUp = isDBConnected();
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptime: Math.round(process.uptime()),
  });
});
