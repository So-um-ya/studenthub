'use strict';

const mongoose = require('mongoose');

const aiClient = require('../services/aiClient');
const paymentService = require('../services/paymentService');
const searchService = require('../services/searchService');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const env = require('../config/env');
const pkg = require('../../package.json');

const MONGO_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

/**
 * Liveness, readiness and capability reporting.
 *
 * The start page and the frontend both read `/api/health` to decide what to
 * show, so it has to be honest about degraded modes rather than answering "ok"
 * whatever the state of things. Nothing here reveals a URI, a token or a secret
 * — only whether a dependency is reachable and which mode it is running in.
 */

/** Cheap liveness probe: is the process up and is Mongo connected? */
const health = asyncHandler(async (_req, res) => {
  const dbState = MONGO_STATES[mongoose.connection.readyState] || 'unknown';
  const healthy = dbState === 'connected';
  return ok(
    res,
    {
      status: healthy ? 'ok' : 'degraded',
      version: pkg.version,
      environment: env.nodeEnv,
      uptimeSeconds: Math.round(process.uptime()),
      database: { state: dbState, name: mongoose.connection.name || null },
    },
    { status: healthy ? 200 : 503 }
  );
});

/**
 * What this deployment can actually do right now. `ai.available: false` means
 * search still works through the local heuristic intent extractor and ranker,
 * which is why it is reported rather than hidden — a degraded search is a
 * different product from a broken one.
 */
const readiness = asyncHandler(async (req, res) => {
  const deep = req.query.deep === 'true';
  const dbState = MONGO_STATES[mongoose.connection.readyState] || 'unknown';
  const ai = deep ? { available: await aiClient.isAvailable({ force: true }) } : aiClient.lastHealth();
  const provider = paymentService.provider();

  return ok(res, {
    status: dbState === 'connected' ? 'ok' : 'degraded',
    database: { state: dbState },
    ai: {
      ...ai,
      /** Search never hard-fails on the AI service being down. */
      fallback: 'local heuristic intent extraction + local ranking',
    },
    payments: { provider: provider.name, isSimulated: provider.isSimulated },
    search: { weights: searchService.status().weights },
  });
});

/**
 * Whether the database has anything in it. The start page uses this to decide
 * between "run the seed" and "open the app", so an empty install explains itself
 * instead of looking broken.
 */
const dataStatus = asyncHandler(async (_req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return ok(res, { seeded: false, reason: 'Database not connected', counts: {} });
  }
  const { User, College, Service, JobPost, Skill } = require('../models');
  const [users, colleges, services, jobs, skills, demoUsers] = await Promise.all([
    User.estimatedDocumentCount(),
    College.estimatedDocumentCount(),
    Service.estimatedDocumentCount(),
    JobPost.estimatedDocumentCount(),
    Skill.estimatedDocumentCount(),
    User.countDocuments({ isDemo: true }),
  ]);

  return ok(res, {
    seeded: users > 0 && colleges > 0,
    counts: { users, colleges, services, jobs, skills },
    /** Demo accounts are flagged in the data, not merely by convention. */
    demoUsers,
  });
});

module.exports = { health, readiness, dataStatus };
