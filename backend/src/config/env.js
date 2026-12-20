'use strict';

const path = require('path');
const dotenv = require('dotenv');

// Load .env from the backend root regardless of the process working directory.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isTest = process.env.NODE_ENV === 'test';

/** Read an integer env var, falling back to a default when unset/invalid. */
function int(name, fallback) {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Read a boolean env var ("true"/"1" are truthy). */
function bool(name, fallback = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true' || raw === '1';
}

/** Read a comma-separated list env var, trimmed and de-blanked. */
function list(name) {
  return (process.env[name] || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest,
  port: int('PORT', 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  /**
   * Browser origins allowed to call the API with credentials. Defaults to the
   * dev client; set CORS_ORIGINS (comma-separated) for staging/production. An
   * allow-list rather than a wildcard because the refresh cookie rides along.
   */
  corsOrigins: (() => {
    const configured = list('CORS_ORIGINS');
    const fallback = [process.env.CLIENT_URL || 'http://localhost:5173'];
    return configured.length ? configured : fallback;
  })(),
  logLevel: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),

  mongoUri: isTest
    ? process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/studenthub_test'
    : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/studenthub',

  jwt: {
    secret: process.env.JWT_SECRET || (isTest ? 'test-access-secret' : ''),
    refreshSecret: process.env.JWT_REFRESH_SECRET || (isTest ? 'test-refresh-secret' : ''),
    accessExpires: process.env.JWT_ACCESS_EXPIRES || '15m',
    refreshExpires: process.env.JWT_REFRESH_EXPIRES || '30d',
  },
  cookieSecure: bool('COOKIE_SECURE', false),

  ai: {
    baseUrl: process.env.AI_BASE_URL || 'http://127.0.0.1:8000',
    token: process.env.AI_SERVICE_TOKEN || 'local-dev-shared-secret',
    timeoutMs: int('AI_TIMEOUT_MS', 20000),
  },

  payments: {
    provider: process.env.PAYMENT_PROVIDER || 'mock',
    platformFeePercent: Number(process.env.PLATFORM_FEE_PERCENT || 5),
  },

  rateLimit: {
    windowMs: int('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    max: int('RATE_LIMIT_MAX', 300),
    authMax: int('AUTH_RATE_LIMIT_MAX', 20),
    searchMax: int('SEARCH_RATE_LIMIT_MAX', 60),
  },

  uploads: {
    maxBytes: int('UPLOAD_MAX_BYTES', 5 * 1024 * 1024),
    dir: path.resolve(__dirname, '../../uploads'),
  },
};

// Fail fast in non-test environments when critical secrets are missing.
if (!isTest) {
  const missing = [];
  if (!env.jwt.secret) missing.push('JWT_SECRET');
  if (!env.jwt.refreshSecret) missing.push('JWT_REFRESH_SECRET');
  if (missing.length) {
    // eslint-disable-next-line no-console
    console.error(
      `[config] Missing required environment variables: ${missing.join(', ')}.\n` +
        'Copy .env.example to .env and fill them in before starting the server.'
    );
    process.exit(1);
  }
}

module.exports = env;
