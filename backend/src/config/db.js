'use strict';

const mongoose = require('mongoose');
const env = require('./env');
const logger = require('./logger');

mongoose.set('strictQuery', true);
// Guard against accidental `$where`-style operator injection at the driver level.
mongoose.set('sanitizeFilter', true);

let connecting = null;

/**
 * Connect to MongoDB (idempotent — repeat calls reuse the in-flight promise).
 * @param {string} [uri] override URI, used by the test harness.
 */
async function connectDB(uri = env.mongoUri) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connecting) return connecting;

  connecting = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 20,
      minPoolSize: 2,
    })
    .then((conn) => {
      logger.info(`MongoDB connected → ${conn.connection.name}`);
      return conn.connection;
    })
    .catch((err) => {
      connecting = null;
      logger.error(`MongoDB connection failed: ${err.message}`);
      throw err;
    });

  return connecting;
}

/** Close the active connection (used on shutdown and after tests). */
async function disconnectDB() {
  connecting = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

mongoose.connection.on('error', (err) => logger.error(`MongoDB error: ${err.message}`));
mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));

module.exports = { connectDB, disconnectDB, mongoose };
