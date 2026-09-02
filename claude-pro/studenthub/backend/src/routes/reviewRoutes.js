'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireVerified } = require('../middleware/authorize');
const { writeLimiter } = require('../middleware/rateLimit');

/**
 * `/api/reviews` — writing and maintaining reviews.
 *
 * Reading a student's reviews is not here: that is `GET /api/users/:id/reviews`,
 * because reputation is an aspect of a profile rather than a resource you look up
 * on its own. This router is the authoring side.
 *
 * `POST /` takes a `requestId`, not a `revieweeId`. That is the whole integrity
 * story in one design choice — a rating can only exist where a completed,
 * escrow-settled request already exists, so the numbers on a profile are always
 * backed by work that actually happened.
 */

const router = Router();

router.post(
  '/',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.engagement.createReview),
  c.review.createReview
);

/** Reviews written by the signed-in student. */
router.get('/mine', authenticate, validate({ query: v.common.pageQuery(10, 50) }), c.review.listMine);
/** Completed requests still owed a review — the dashboard nudge. */
router.get('/pending', authenticate, c.review.pending);

router.patch('/:id', authenticate, validate(v.engagement.updateReview), c.review.updateReview);
router.delete('/:id', authenticate, validate(v.engagement.reviewId), c.review.removeReview);
/**
 * Flagging is a reader's action, so it needs no ownership: it raises a moderation
 * signal on someone else's review rather than editing it.
 */
router.post('/:id/flag', authenticate, validate(v.engagement.reviewId), c.review.flagReview);

module.exports = router;
