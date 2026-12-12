// Why: one structured logger for the whole backend. JSON in production (machine-readable),
// pretty in development (human-readable), silent in tests (clean Jest output).
import pino from 'pino';
import { env } from './env.js';

const options = { level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL };

function hasPrettyTransport() {
  try {
    import.meta.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

if (env.NODE_ENV === 'development' && hasPrettyTransport()) {
  options.transport = {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'HH:MM:ss',
      // Request lines already say "GET /path 200 3ms"; the structured fields stay in JSON logs.
      ignore: 'pid,hostname,req,res,responseTime',
    },
  };
}

export const logger = pino(options);
