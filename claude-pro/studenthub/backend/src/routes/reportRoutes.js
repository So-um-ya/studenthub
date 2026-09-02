'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

/**
 * `/api/reports` — what a student can do about a bad experience (spec §35).
 *
 * Only two routes: file a report, and see the ones you filed. The queue itself
 * lives under `/api/admin/reports`, because who is being reported and what was
 * done about it is not a reporter's business — they get told their report was
 * actioned, not what happened to the other account.
 *
 * `GET /mine` exists so reporting does not feel like shouting into a void. That
 * is the difference between a moderation system students use and one they give up
 * on.
 */

const router = Router();

router.post(
  '/',
  authenticate,
  writeLimiter,
  validate(v.moderation.createReport),
  c.report.createReport
);
router.get('/mine', authenticate, validate(v.moderation.listMyReports), c.report.listMine);

module.exports = router;
