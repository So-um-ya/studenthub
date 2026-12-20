'use strict';

const http = require('http');

const env = require('./config/env');
const logger = require('./config/logger');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { initSockets } = require('./sockets');

/**
 * Process entry point: connect, listen, and shut down cleanly.
 *
 * The order matters. Mongo is connected *before* the port opens, so the server
 * never accepts a request it cannot answer — a health check that returns 200 while
 * the database is still connecting is worse than one that is briefly unreachable.
 *
 * Everything else lives in `app.js` and `sockets/index.js`. This file is small on
 * purpose: it is the only part of the backend that knows about the process, and
 * nothing in the application should have to.
 */

const server = http.createServer(app);

async function start() {
  await connectDB();
  initSockets(server);

  server.listen(env.port, () => {
    logger.info(`StudentHub API listening on http://localhost:${env.port} (${env.nodeEnv})`);
    logger.info(`Start page → http://localhost:${env.port}/`);
    logger.info(`Health     → http://localhost:${env.port}/api/health`);
  });
}

/**
 * Stop accepting connections, then let the sockets and the driver close their own
 * work. `force` is a backstop for a connection that refuses to drain — a deploy
 * that hangs forever on shutdown is how a rolling restart turns into an outage.
 */
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — shutting down`);

  const force = setTimeout(() => {
    logger.warn('Graceful shutdown timed out — exiting');
    process.exit(1);
  }, 10_000);
  force.unref();

  try {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    clearTimeout(force);
    logger.info('Shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error(`Shutdown failed: ${err.message}`);
    process.exit(1);
  }
}

['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => shutdown(signal)));

/**
 * An unhandled rejection or uncaught exception leaves the process in a state we
 * cannot reason about. Log it with full detail server-side, then exit and let the
 * supervisor restart us clean, rather than serving requests from a broken heap.
 */
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    message: reason?.message || String(reason),
    stack: reason?.stack,
  });
  shutdown('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { message: err.message, stack: err.stack });
  shutdown('uncaughtException');
});

start().catch((err) => {
  logger.error(`Failed to start: ${err.message}`);
  process.exit(1);
});

module.exports = { server, start, shutdown };
