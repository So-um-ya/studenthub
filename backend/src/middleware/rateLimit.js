'use strict';

const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const jsonHandler = (message) => (req, res) => {
  res.status(429).json({ success: false, message });
};

const base = {
  standardHeaders: true,
  legacyHeaders: false,
  // Tests hammer the API intentionally; limits would make them flaky.
  skip: () => env.isTest,
};

/** Broad limiter applied to the whole /api surface. */
const apiLimiter = rateLimit({
  ...base,
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.max,
  handler: jsonHandler('Too many requests. Please slow down and try again shortly.'),
});

/** Tight limiter for credential endpoints — blunts brute-force attempts. */
const authLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.authMax,
  skipSuccessfulRequests: true,
  handler: jsonHandler('Too many attempts. Please wait 15 minutes before trying again.'),
});

/** AI search is the most expensive call we make — limit it per user/IP. */
const searchLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  max: env.rateLimit.searchMax,
  keyGenerator: (req) => req.userId || req.ip,
  handler: jsonHandler('You are searching very quickly. Give it a few seconds.'),
});

/** Guards write endpoints that fan out notifications (messages, requests). */
const writeLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => req.userId || req.ip,
  handler: jsonHandler('You are sending things too quickly. Please pause a moment.'),
});

module.exports = { apiLimiter, authLimiter, searchLimiter, writeLimiter };
