// Why: request logs that are useful instead of noisy. One line per request ("GET /api/... 200 3ms") with
// only method, url and status: no headers, so tokens or signatures can never leak into logs, and a
// screen of output is readable. The UI polls the API every 2s, so successful API reads go to debug
// (hidden at the default info level); captured webhooks and anything that failed stay visible.
import { pinoHttp } from 'pino-http';

export function requestLogLevel(req, res, err) {
  if (err || res.statusCode >= 500) return 'error';
  if (res.statusCode >= 400) return 'warn';
  if (req.method === 'GET' && req.originalUrl?.startsWith('/api/')) return 'debug';
  return 'info';
}

const line = (req, res, ms) => `${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`;

/** @param {import('pino').Logger} logger */
export function createHttpLogger(logger) {
  return pinoHttp({
    logger,
    customLogLevel: requestLogLevel,
    customSuccessMessage: (req, res, ms) => line(req, res, ms),
    customErrorMessage: (req, res, _err, ms) => line(req, res, ms),
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
    // Defence in depth: headers are not serialized at all, but if someone adds them back later,
    // credentials still stay out of the logs.
    redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-manage-token"]'],
  });
}
