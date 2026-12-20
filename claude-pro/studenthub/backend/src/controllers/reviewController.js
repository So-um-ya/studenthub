'use strict';

const reviewService = require('../services/reviewService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');

/**
 * Reviews and reputation (spec §18).
 *
 * A review can only be written from a completed request, and only by one of its
 * two parties — the service enforces that, which is what makes every rating on
 * the platform traceable to real, paid-for work. Reputation is never written
 * here: `reputationService` recomputes it from the reviews themselves, so the
 * cached numbers on a profile can always be rebuilt from scratch and can never
 * drift upward on their own.
 */

const createReview = asyncHandler(async (req, res) =>
  created(res, await reviewService.create(req.userId, req.body.requestId, req.body), 'Review posted')
);

/**
 * Reviews *about* a student live at `GET /api/users/:id/reviews` — a profile's
 * reputation is part of the profile, not a separate resource to look up.
 */

/** Reviews this student has written — their own history, not their reputation. */
const listMine = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await reviewService.listByReviewer(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/**
 * Completed requests still awaiting a review from this student. Drives the
 * dashboard prompt — the reason a demo database has real ratings on it.
 */
const pending = asyncHandler(async (req, res) => ok(res, await reviewService.pending(req.userId)));

/**
 * Edits are allowed inside a short window. After it closes the review is fixed:
 * a worker should not be able to talk a customer into rewriting history weeks
 * later, and the window length is the service's to own, not this handler's.
 */
const updateReview = asyncHandler(async (req, res) =>
  ok(res, await reviewService.update(req.userId, req.params.id, req.body), { message: 'Review updated' })
);

const removeReview = asyncHandler(async (req, res) =>
  ok(res, await reviewService.remove(req.userId, req.params.id, { role: req.user.role }), {
    message: 'Review removed',
  })
);

/** Flag a review for moderation; visibility only ever changes via an admin. */
const flagReview = asyncHandler(async (req, res) =>
  ok(res, await reviewService.flag(req.params.id), { message: 'Review reported for review' })
);

module.exports = {
  createReview,
  listMine,
  pending,
  updateReview,
  removeReview,
  flagReview,
};
