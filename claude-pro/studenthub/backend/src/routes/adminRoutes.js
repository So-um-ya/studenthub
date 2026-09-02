'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/authorize');

/**
 * `/api/admin` (spec §27, §35).
 *
 * The guards are applied once at the router level rather than repeated per route.
 * That is deliberate: a new admin endpoint added later inherits the protection
 * instead of depending on whoever adds it remembering both middlewares.
 *
 * The report queue lives here rather than under `/api/reports` because reviewing
 * reports and acting on accounts are the same job — a moderator reads the queue
 * and then warns, suspends or dismisses from the same screen, and both halves of
 * that write to the same audit trail.
 */

const router = Router();

router.use(authenticate, requireAdmin);

/* -------------------------------- dashboard -------------------------------- */

router.get('/stats', validate(v.moderation.statsQuery), c.admin.stats);
/** Top queries and — more usefully — the ones that returned nothing. */
router.get('/search-insights', validate(v.moderation.statsQuery), c.admin.searchInsights);
router.get('/moderation-summary', c.admin.moderationSummary);

/* ------------------------------- report queue ------------------------------- */

router.get('/reports', validate(v.moderation.listReports), c.report.listReports);
router.get('/reports/counts', c.report.reportCounts);
/** One report with its target snapshot and the pattern counts around it. */
router.get('/reports/:id', validate(v.moderation.getReport), c.report.getReport);
/** Review, Warn, Suspend, Ban or Dismiss — one operation, one audit entry. */
router.post('/reports/:id/resolve', validate(v.moderation.resolveReport), c.report.resolveReport);

/* ----------------------------- user management ----------------------------- */

router.get('/users', validate(v.moderation.listUsers), c.admin.listUsers);
router.get('/users/:id', validate(v.moderation.userId), c.admin.getUser);
router.patch('/users/:id/status', validate(v.moderation.updateUserStatus), c.admin.updateUserStatus);
router.patch('/users/:id/verify', validate(v.moderation.setUserVerified), c.admin.setUserVerified);

/* --------------------------- content moderation --------------------------- */

router.patch('/services/:id', validate(v.moderation.moderateService), c.admin.moderateService);
/** Hidden, never deleted: the review still belongs to a real transaction. */
router.patch('/reviews/:id/visibility', validate(v.moderation.setReviewVisibility), c.admin.setReviewVisibility);

/* ------------------------------- maintenance ------------------------------- */

router.get('/embeddings', c.admin.embeddingStatus);
router.post('/embeddings/sync', validate(v.moderation.embeddingSync), c.admin.syncEmbeddings);
/** Rebuild every denormalised counter from source. Idempotent by design. */
router.post('/refresh-derived', c.admin.refreshDerivedData);

module.exports = router;
