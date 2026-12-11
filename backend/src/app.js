// Why: builds the Express app without listening or connecting to MongoDB, so Supertest can import it
// directly and tests control the database themselves. server.js owns the process lifecycle.
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './config/logger.js';
import { routes } from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(
  pinoHttp({
    logger,
    // Request logs must never contain credentials (manage tokens arrive in Authorization from M2).
    redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-manage-token"]'],
  }),
);
app.use(routes);
app.use(notFound);
app.use(errorHandler);
