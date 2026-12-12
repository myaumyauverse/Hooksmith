// Why: builds the Express app without listening or connecting to MongoDB, so Supertest can import it
// directly and tests control the database themselves. server.js owns the process lifecycle.
// createApp takes the abuse limits as options so tests can build an app with tiny limits; `app` is
// the one configured from the environment.
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createHttpLogger } from './lib/requestLog.js';
import { createRoutes, envGuards } from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

/** @param {Parameters<typeof createRoutes>[0]} [guards]  defaults to the env limits */
export function createApp(guards = envGuards()) {
  const app = express();

  app.disable('x-powered-by');
  // A fixed hop count, never `true`: `true` would take the leftmost X-Forwarded-For entry, which any
  // caller can write. With N hops, req.ip is the address the outermost trusted proxy saw.
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.use(createHttpLogger(logger));
  const routes = createRoutes(guards);
  app.locals.hookLimiters = routes.hookLimiters;
  app.use(routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
