// Why: the JSON management API under /api, plus the live stream of a bin, replay, and Swagger UI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { isDBConnected } from '../config/db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import {
  requireJobManageToken,
  requireManageToken,
  requireRequestManageToken,
} from '../middleware/requireManageToken.js';
import {
  createBinSchema,
  exportQuerySchema,
  listRequestsQuerySchema,
  slugParamsSchema,
  testWebhookSchema,
  updateBinSchema,
} from '../validators/binSchemas.js';
import {
  binQuerySchema,
  diffQuerySchema,
  replaySchema,
  requestIdParamsSchema,
  respondRequestSchema,
  updateRequestSchema,
  verifySignatureSchema,
} from '../validators/requestSchemas.js';
import {
  createRuleSchema,
  jobIdParamsSchema,
  listJobsQuerySchema,
  rerunRuleSchema,
  ruleParamsSchema,
  updateRuleSchema,
  updateVarsSchema,
} from '../validators/ruleSchemas.js';
import {
  createMonitorSchema,
  monitorParamsSchema,
  updateMonitorSchema,
} from '../validators/monitorSchemas.js';
import * as binController from '../controllers/binController.js';
import * as monitorController from '../controllers/monitorController.js';
import * as requestController from '../controllers/requestController.js';
import * as ruleController from '../controllers/ruleController.js';
import * as streamController from '../controllers/streamController.js';

export const apiRoutes = Router();

const openapiPath = fileURLToPath(new URL('../../../docs/openapi.yaml', import.meta.url));
const openapiYaml = readFileSync(openapiPath, 'utf8');

const swaggerHtml = swaggerUi
  .generateHTML(null, {
    swaggerUrl: '/api/docs/openapi.yaml',
    customSiteTitle: 'Hooksmith API Docs',
    swaggerOptions: { validatorUrl: null },
  })
  .replaceAll('href="./', 'href="/api/docs/')
  .replaceAll('src="./', 'src="/api/docs/');

apiRoutes.get('/docs/openapi.yaml', (req, res) => {
  res.type('application/yaml; charset=utf-8').send(openapiYaml);
});
apiRoutes.use('/docs', swaggerUi.serveWithOptions({ redirect: false }));
apiRoutes.get('/docs', (req, res) => {
  res.type('text/html; charset=utf-8').send(swaggerHtml);
});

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

apiRoutes.post('/bins', validate({ body: createBinSchema }), asyncHandler(binController.createBin));
apiRoutes.get(
  '/bins/:slug',
  validate({ params: slugParamsSchema }),
  asyncHandler(binController.getBin),
);

apiRoutes.patch(
  '/bins/:slug',
  validate({ params: slugParamsSchema, body: updateBinSchema }),
  requireManageToken,
  asyncHandler(binController.updateBin),
);
// Irreversible: removes the bin, its requests and its jobs. Works on an expired bin too, so its
// owner can clean up before the TTL sweep does.
apiRoutes.delete(
  '/bins/:slug',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  asyncHandler(binController.deleteBin),
);

// Share links: the UI checks a token from a "#manage=" link before saving it. 204 = valid,
// 401/403/404 come from requireManageToken. Nothing is returned, so the endpoint leaks nothing.
apiRoutes.get(
  '/bins/:slug/manage',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  binController.checkManageToken,
);

// No manage token: anyone with the slug can already POST to /hook/:slug, so a token would add nothing.
apiRoutes.post(
  '/bins/:slug/test-webhook',
  validate({ params: slugParamsSchema, body: testWebhookSchema }),
  asyncHandler(binController.sendTestWebhook),
);

apiRoutes.get(
  '/bins/:slug/requests',
  validate({ params: slugParamsSchema, query: listRequestsQuerySchema }),
  asyncHandler(requestController.listRequests),
);
// Free export (JSON, CSV, HAR) of what the list shows: public like the list, same filters.
apiRoutes.get(
  '/bins/:slug/export',
  validate({ params: slugParamsSchema, query: exportQuerySchema }),
  asyncHandler(requestController.exportRequests),
);
apiRoutes.delete(
  '/bins/:slug/requests',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  asyncHandler(requestController.clearRequests),
);

// Public like the request list: the slug is the read secret. Last-Event-ID is parsed leniently in the
// controller (a bad value means "live only"), so there is no query schema to reject it.
apiRoutes.get(
  '/bins/:slug/stream',
  validate({ params: slugParamsSchema }),
  asyncHandler(streamController.streamRequests),
);

// Manage token required: replay makes this server send HTTP to a URL of the caller's choice, so
// without it anyone who knows a slug could use the server as a proxy (into localhost in dev mode).
apiRoutes.post(
  '/requests/:id/replay',
  validate({ params: requestIdParamsSchema, body: replaySchema }),
  requireRequestManageToken,
  asyncHandler(requestController.replayRequest),
);

apiRoutes.post(
  '/requests/:id/respond',
  validate({ params: requestIdParamsSchema, body: respondRequestSchema }),
  requireRequestManageToken,
  asyncHandler(requestController.respondRequest),
);

// Read-only, like the request list: no manage token, but the bin's slug must match (?bin=).
apiRoutes.get(
  '/requests/:id/curl',
  validate({ params: requestIdParamsSchema, query: binQuerySchema }),
  asyncHandler(requestController.getCurl),
);

apiRoutes.get(
  '/requests/diff',
  validate({ query: diffQuerySchema }),
  asyncHandler(requestController.diffRequests),
);

// Manage token required: it lets the caller test guesses of a secret against a stored request.
apiRoutes.post(
  '/requests/:id/verify-signature',
  validate({ params: requestIdParamsSchema, body: verifySignatureSchema }),
  requireRequestManageToken,
  asyncHandler(requestController.verifySignature),
);

// The owner's annotations (tags, pin, note) and deleting one request: manage token required.
apiRoutes.patch(
  '/requests/:id',
  validate({ params: requestIdParamsSchema, body: updateRequestSchema }),
  requireRequestManageToken,
  asyncHandler(requestController.updateRequest),
);
apiRoutes.delete(
  '/requests/:id',
  validate({ params: requestIdParamsSchema }),
  requireRequestManageToken,
  asyncHandler(requestController.deleteRequest),
);

// Automation rules (M11): all endpoints require the manage token so rule targets stay private.
apiRoutes.get(
  '/bins/:slug/rules',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  asyncHandler(ruleController.listRules),
);
apiRoutes.post(
  '/bins/:slug/rules',
  validate({ params: slugParamsSchema, body: createRuleSchema }),
  requireManageToken,
  asyncHandler(ruleController.createRule),
);
apiRoutes.patch(
  '/bins/:slug/rules/:ruleId',
  validate({ params: ruleParamsSchema, body: updateRuleSchema }),
  requireManageToken,
  asyncHandler(ruleController.updateRule),
);
apiRoutes.delete(
  '/bins/:slug/rules/:ruleId',
  validate({ params: ruleParamsSchema }),
  requireManageToken,
  asyncHandler(ruleController.deleteRule),
);
apiRoutes.post(
  '/bins/:slug/rules/:ruleId/rerun',
  validate({ params: ruleParamsSchema, body: rerunRuleSchema }),
  requireManageToken,
  asyncHandler(ruleController.rerunRule),
);
apiRoutes.get(
  '/bins/:slug/jobs',
  validate({ params: slugParamsSchema, query: listJobsQuerySchema }),
  requireManageToken,
  asyncHandler(ruleController.listJobs),
);
apiRoutes.post(
  '/jobs/:id/retry',
  validate({ params: jobIdParamsSchema }),
  requireJobManageToken,
  asyncHandler(ruleController.retryJob),
);
apiRoutes.get(
  '/bins/:slug/vars',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  asyncHandler(ruleController.listVars),
);
apiRoutes.patch(
  '/bins/:slug/vars',
  validate({ params: slugParamsSchema, body: updateVarsSchema }),
  requireManageToken,
  asyncHandler(ruleController.updateVars),
);
apiRoutes.get('/rule-templates', ruleController.listTemplates);

// Endpoint monitors (M16): manage token required so probe targets and alert webhooks stay private.
apiRoutes.get(
  '/bins/:slug/monitors',
  validate({ params: slugParamsSchema }),
  requireManageToken,
  asyncHandler(monitorController.listMonitors),
);
apiRoutes.post(
  '/bins/:slug/monitors',
  validate({ params: slugParamsSchema, body: createMonitorSchema }),
  requireManageToken,
  asyncHandler(monitorController.createMonitor),
);
apiRoutes.patch(
  '/bins/:slug/monitors/:monitorId',
  validate({ params: monitorParamsSchema, body: updateMonitorSchema }),
  requireManageToken,
  asyncHandler(monitorController.updateMonitor),
);
apiRoutes.delete(
  '/bins/:slug/monitors/:monitorId',
  validate({ params: monitorParamsSchema }),
  requireManageToken,
  asyncHandler(monitorController.deleteMonitor),
);
apiRoutes.post(
  '/bins/:slug/monitors/:monitorId/check-now',
  validate({ params: monitorParamsSchema }),
  requireManageToken,
  asyncHandler(monitorController.checkNow),
);
