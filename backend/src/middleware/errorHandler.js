'use strict';

const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const env = require('../config/env');

/** 404 for unmatched API routes. */
function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/** Translate framework/driver errors into a user-safe ApiError. */
function normalise(err) {
  if (err instanceof ApiError) return err;

  // Mongoose: bad ObjectId
  if (err.name === 'CastError') {
    return ApiError.badRequest(`Invalid ${err.path === '_id' ? 'id' : err.path}`);
  }

  // Mongoose: schema validation
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return ApiError.unprocessable('Please check the highlighted fields', { details });
  }

  // MongoDB duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    const friendly =
      field === 'email'
        ? 'An account with that email already exists'
        : `That ${field.replace(/([A-Z])/g, ' $1').toLowerCase()} is already taken`;
    return ApiError.conflict(friendly);
  }

  // JSON body parse failure
  if (err.type === 'entity.parse.failed') return ApiError.badRequest('Malformed JSON body');
  if (err.type === 'entity.too.large') return ApiError.badRequest('Request body is too large');

  // Multer upload errors
  if (err.name === 'MulterError') {
    const map = {
      LIMIT_FILE_SIZE: 'That file is too large',
      LIMIT_FILE_COUNT: 'Too many files',
      LIMIT_UNEXPECTED_FILE: 'Unexpected file field',
    };
    return ApiError.badRequest(map[err.code] || 'Upload failed');
  }

  return null;
}

/**
 * Terminal error handler. Never leaks stack traces or driver internals to
 * clients; unexpected errors are logged with full detail server-side.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  const known = normalise(err);
  const statusCode = known?.statusCode || err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    logger.error(`${req.method} ${req.originalUrl} → ${statusCode}`, {
      message: err.message,
      stack: err.stack,
      userId: req.userId || null,
    });
  } else {
    logger.debug(`${req.method} ${req.originalUrl} → ${statusCode}: ${known?.message || err.message}`);
  }

  const body = {
    success: false,
    message: isServerError
      ? 'Something went wrong on our side. Please try again.'
      : known?.message || err.message || 'Request failed',
  };
  if (known?.details) body.details = known.details;
  if (known?.code) body.code = known.code;
  // Stack traces are development-only and never sent in production.
  if (!env.isProd && isServerError) body.debug = { message: err.message, stack: err.stack?.split('\n').slice(0, 5) };

  res.status(statusCode).json(body);
}

module.exports = { notFound, errorHandler };
