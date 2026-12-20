'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');

/**
 * `/api/recommendations` (spec §21).
 *
 * `GET /` returns the whole home feed in one round trip — six blocks, cached per
 * viewer for a couple of minutes. The individual block routes exist for the
 * "show more" links and for pages that need one row on its own, so a section can
 * refresh without re-running the other five.
 *
 * Everything except `/recently-viewed` is readable signed-out: with no history to
 * read from, the service falls back to the marketplace-wide version of each block,
 * which is the honest answer rather than an empty page. View history is private,
 * so that one route requires an account.
 */

const router = Router();

const limitQuery = validate(v.search.home);

router.get('/', optionalAuth, limitQuery, c.recommendation.home);
router.get('/for-you', optionalAuth, limitQuery, c.recommendation.recommendedForYou);
router.get('/popular', optionalAuth, limitQuery, c.recommendation.popularInCollege);
router.get('/trending', optionalAuth, limitQuery, c.recommendation.trending);
router.get('/workers', optionalAuth, limitQuery, c.recommendation.workersYouMayLike);
/** Open jobs matching what this student offers — the seller-side feed. */
router.get('/jobs', optionalAuth, limitQuery, c.recommendation.jobsForYou);

router.get('/recently-viewed', authenticate, limitQuery, c.recommendation.recentlyViewed);

module.exports = router;
