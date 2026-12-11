// Why: the one place that turns any error into the API error shape
// { error: { code, message, details? } }. Controllers just throw; they never format errors themselves.
import { ZodError } from 'zod';
import { AppError } from '../lib/AppError.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

function toAppError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
  }
  // Errors raised by express.json() / body-parser carry a `type`.
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    const limit = err.limit ? ` (limit ${err.limit} bytes)` : '';
    return new AppError(413, 'PAYLOAD_TOO_LARGE', `Request body is too large${limit}`);
  }
  return null;
}

// Express only treats a middleware as an error handler if it declares 4 arguments, so `_next` stays.
export function errorHandler(err, req, res, _next) {
  const known = toAppError(err);

  if (!known) {
    logger.error({ err, path: req.originalUrl }, 'Unhandled error');
    // Never leak internals (stack, driver messages) to clients in production.
    const message = env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message } });
  }

  if (known.statusCode >= 500) logger.error({ err, path: req.originalUrl }, known.message);

  const body = { code: known.code, message: known.message };
  if (known.details !== undefined) body.details = known.details;
  return res.status(known.statusCode).json({ error: body });
}
