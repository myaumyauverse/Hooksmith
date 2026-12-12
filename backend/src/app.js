// Why: builds the Express app without listening or connecting to MongoDB, so Supertest can import it
// directly and tests control the database themselves. server.js owns the process lifecycle.
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createHttpLogger } from './lib/requestLog.js';
import { routes } from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

export const app = express();

app.disable('x-powered-by');
// One hop: Render's proxy. Never `true`, which would trust any client-supplied X-Forwarded-For chain.
if (env.TRUST_PROXY) app.set('trust proxy', 1);
app.use(helmet());
app.use(createHttpLogger(logger));
app.use(routes);
app.use(notFound);
app.use(errorHandler);
