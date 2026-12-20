'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const mongoSanitize = require('express-mongo-sanitize');

const env = require('./config/env');
const logger = require('./config/logger');
const apiRoutes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');

/**
 * The Express application, with no server attached.
 *
 * Keeping `listen()` in `server.js` means the tests can drive this app over
 * supertest without binding a port, and the socket layer can wrap the same app
 * without this file knowing that sockets exist.
 *
 * Middleware order is the security story, top to bottom: set headers before
 * anything is written, decide the origin before a body is parsed, strip Mongo
 * operators before a route ever sees the payload, then rate-limit, then route.
 * The error handler is last, because it can only catch what is declared above it.
 */

const app = express();

/**
 * Behind a load balancer, `req.ip` is only meaningful if we trust exactly as many
 * proxy hops as actually exist — trusting more lets a client forge
 * `X-Forwarded-For` and slip past a per-IP rate limit. One hop in production;
 * none in development, where the connection really is direct.
 */
if (env.isProd) app.set('trust proxy', 1);

app.use(
  helmet({
    /**
     * Uploaded avatars and portfolio images are loaded by the React app from a
     * different origin in development (5173 → 5000). Helmet's default
     * `same-origin` policy would blank them out.
     */
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

/**
 * An allow-list, never `origin: '*'` — the refresh cookie travels on these
 * requests, and a wildcard plus credentials is how a session gets read by any
 * site the student happens to be visiting.
 *
 * Requests with no `Origin` header (curl, health probes, the start page's
 * same-origin fetches) are allowed through: CORS protects browsers from other
 * sites, not the server from tools.
 */
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    exposedHeaders: ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 86400,
  })
);

app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

/**
 * Strip `$`-prefixed and dotted keys so a JSON body can never become a query
 * operator. `sanitize()` is called for its in-place effect instead of using the
 * packaged middleware, which reassigns `req.query` — that works on Express 4 but
 * breaks the moment `req.query` becomes a getter, and a silently-skipped
 * sanitiser is worse than none.
 *
 * Headers are left alone; they are never spread into a filter, and rewriting
 * them here only creates surprises further down.
 */
app.use((req, _res, next) => {
  for (const key of ['body', 'params', 'query']) {
    const target = req[key];
    if (target && typeof target === 'object') mongoSanitize.sanitize(target, { replaceWith: '_' });
  }
  return next();
});

if (!env.isTest) {
  app.use(
    morgan(env.isProd ? 'combined' : 'dev', {
      stream: { write: (line) => logger.info(line.trimEnd()) },
      /**
       * Health probes would otherwise dominate the log with nothing to say.
       * `originalUrl`, not `path`: by the time the response finishes, the router
       * has rewritten `req.url` to the mount-relative path.
       */
      skip: (req) => req.originalUrl.split('?')[0] === '/api/health',
    })
  );
}

/** Uploaded files. Served with a long cache because the names are content-unique. */
app.use(
  '/uploads',
  express.static(env.uploads.dir, {
    maxAge: env.isProd ? '30d' : 0,
    index: false,
    dotfiles: 'deny',
  })
);

/**
 * The start page (`backend/public`) — a real, openable page for launching and
 * exercising the API: health, seed status, register/login and AI search. Static,
 * same-origin, no build step, so it works before the React app exists.
 */
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));

/**
 * The global limiter guards the API surface, but skips the liveness probes: a
 * health check that gets 429'd reports an outage that is not happening.
 */
const UNLIMITED = new Set(['/health', '/readiness']);
app.use(
  '/api',
  (req, res, next) => (UNLIMITED.has(req.path) ? next() : apiLimiter(req, res, next)),
  apiRoutes
);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
