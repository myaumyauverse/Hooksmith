// Why: one structured logger for the whole backend. JSON in production (machine-readable),
// pretty in development (human-readable), silent in tests (clean Jest output).
import pino from 'pino';
import { env } from './env.js';

const options = { level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL };

if (env.NODE_ENV === 'development') {
  options.transport = {
    target: 'pino-pretty',
    options: { colorize: true, translateTime: 'HH:MM:ss' },
  };
}

export const logger = pino(options);
