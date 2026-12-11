// Why: a single place that owns the MongoDB connection lifecycle, so server.js (boot/shutdown)
// and the health route agree on what "connected" means.
import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

export async function connectDB(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, {
    // Build indexes automatically outside production; production runs scripts/ensure-indexes.js.
    autoIndex: env.NODE_ENV !== 'production',
    serverSelectionTimeoutMS: 10_000,
  });
  logger.info(
    { host: mongoose.connection.host, db: mongoose.connection.name },
    'MongoDB connected',
  );
}

export async function disconnectDB() {
  await mongoose.disconnect();
  logger.info('MongoDB disconnected');
}

export function isDBConnected() {
  return mongoose.connection.readyState === 1;
}
