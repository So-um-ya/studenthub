'use strict';

/** Operational error carrying an HTTP status code and optional field details. */
class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message user-safe message
   * @param {object} [options]
   * @param {Array|object} [options.details] validation details
   * @param {string} [options.code] machine-readable code
   */
  constructor(statusCode, message, { details, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.isOperational = true;
    if (details) this.details = details;
    if (code) this.code = code;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(msg = 'Invalid request', opts) {
    return new ApiError(400, msg, opts);
  }
  static unauthorized(msg = 'Authentication required', opts) {
    return new ApiError(401, msg, opts);
  }
  static forbidden(msg = 'You do not have permission to do that', opts) {
    return new ApiError(403, msg, opts);
  }
  static notFound(msg = 'Resource not found', opts) {
    return new ApiError(404, msg, opts);
  }
  static conflict(msg = 'Resource already exists', opts) {
    return new ApiError(409, msg, opts);
  }
  static unprocessable(msg = 'Validation failed', opts) {
    return new ApiError(422, msg, opts);
  }
  static tooMany(msg = 'Too many requests, please slow down', opts) {
    return new ApiError(429, msg, opts);
  }
  static internal(msg = 'Something went wrong on our side', opts) {
    return new ApiError(500, msg, opts);
  }
  static serviceUnavailable(msg = 'Service temporarily unavailable', opts) {
    return new ApiError(503, msg, opts);
  }
}

module.exports = ApiError;
