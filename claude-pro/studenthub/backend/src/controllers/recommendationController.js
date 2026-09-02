'use strict';

const recommendationService = require('../services/recommendationService');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');

/**
 * Recommendations (spec §21).
 *
 * Every block here is a MongoDB query over real listings, students and activity
 * — the AI is not asked to dream up a homepage. "Recommended for you" reads the
 * caller's own view/search/request history, "Popular in your college" reads
 * request counts on their campus, "Trending" measures genuine velocity over the
 * last fortnight and says so in `basis` when there is not enough activity yet to
 * measure. A row that would be empty comes back empty rather than padded.
 *
 * `req.user` is optional throughout: a signed-out visitor gets the
 * marketplace-wide version of each block, which is the honest answer for someone
 * with no history.
 */

/** The whole dashboard in one call — six blocks, cached per viewer, ~2 min TTL. */
const home = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.home(req.user, { limit: req.query.limit }))
);

const recommendedForYou = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.recommendedForYou(req.user, { limit: req.query.limit }))
);

const popularInCollege = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.popularInCollege(req.user, { limit: req.query.limit }))
);

const trending = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.trendingServices(req.user, { limit: req.query.limit }))
);

/** Requires a signed-in student: it is their own view history, nobody else's. */
const recentlyViewed = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.recentlyViewed(req.userId, { limit: req.query.limit }))
);

const workersYouMayLike = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.workersYouMayLike(req.user, { limit: req.query.limit }))
);

/** The seller-side mirror: open jobs matching the skills this student offers. */
const jobsForYou = asyncHandler(async (req, res) =>
  ok(res, await recommendationService.jobsForYou(req.user, { limit: req.query.limit }))
);

module.exports = {
  home,
  recommendedForYou,
  popularInCollege,
  trending,
  recentlyViewed,
  workersYouMayLike,
  jobsForYou,
};
