// Why: the process entry point. Connects MongoDB before accepting traffic, and on SIGINT/SIGTERM stops
// taking new connections, lets in-flight requests finish, then closes the DB. A timer forces exit
// if something hangs, so deploys and Ctrl+C never leave a zombie process.
import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { listen } from './lib/listen.js';
import { closeAllStreams } from './services/streamService.js';
import { holdRegistry } from './services/holdRespondService.js';
import { startCleanup } from './services/cleanupService.js';
import { createWorker } from './services/queueService.js';
import { runAction } from './services/actionRunner.js';
import { startMonitorScheduler } from './services/monitorService.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function start() {
  await connectDB();
  const server = await listen(app, env.PORT);
  logger.info(`Hooksmith API listening on http://localhost:${env.PORT}`);
  const stopCleanup = startCleanup();
  const worker = createWorker({ execute: runAction });
  const monitorScheduler = startMonitorScheduler();

  let shuttingDown = false;
  const shutdown = (reason, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, 'Shutting down');

    const force = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    force.unref();

    stopCleanup();
    // Live streams and held responses never finish quickly on their own during shutdown.
    holdRegistry.closeAll();
    closeAllStreams();
    server.close(async (err) => {
      if (err) logger.error({ err }, 'Error while closing HTTP server');
      try {
        await worker.stop();
        await monitorScheduler.stop();
        await disconnectDB();
      } catch (dbErr) {
        logger.error({ err: dbErr }, 'Error while disconnecting MongoDB');
      }
      process.exit(err ? 1 : exitCode);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
}

start().catch((err) => {
  // A busy port is a setup problem, not a bug: one readable line, no stack trace.
  if (err.code === 'PORT_IN_USE') logger.fatal(err.message);
  else logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
