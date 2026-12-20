'use strict';

const { Router } = require('express');

const c = require('../controllers');

/**
 * Health and diagnostics.
 *
 * Mounted at the API root rather than under a resource, and left unauthenticated
 * on purpose: a load balancer or container orchestrator has no token, and a
 * health check that needs one is a health check that reports "unhealthy" the
 * moment auth breaks.
 *
 * What they deliberately do *not* return: connection strings, API keys, provider
 * credentials or stack traces. `/readiness` says whether the AI service answered
 * and what the fallback is — never how to reach it.
 *
 * `/data-status` is what the start page reads to decide whether to offer "seed
 * the database" or "open the app".
 */

const router = Router();

router.get('/health', c.system.health);
/** `?deep=true` also pings the Python AI service instead of using its cached health. */
router.get('/readiness', c.system.readiness);
router.get('/data-status', c.system.dataStatus);

module.exports = router;
