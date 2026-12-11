// Why: unknown routes should get the same JSON error shape as every other failure, not Express's HTML page.
import { AppError } from '../lib/AppError.js';

export function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}
