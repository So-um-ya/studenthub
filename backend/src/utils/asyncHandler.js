'use strict';

/**
 * Wrap an async route handler so rejected promises reach the Express error
 * middleware instead of becoming unhandled rejections.
 * @param {Function} fn
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
