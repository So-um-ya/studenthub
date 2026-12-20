'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');

/**
 * `/api/users` — profiles, the worker directory and account settings.
 *
 * Route order matters here: `/workers` and everything under `/me` are declared
 * before `/:id`, otherwise Express would read "workers" as an id.
 *
 * Public profile reads use `optionalAuth` rather than `authenticate`. A profile
 * is how the marketplace is discoverable, so a signed-out visitor can see one —
 * but a signed-in viewer also gets the visit recorded, which is what feeds
 * "recently viewed" and the interest graph behind recommendations.
 */

const router = Router();

/** Browse students offering work — the directory behind the Explore page. */
router.get('/workers', optionalAuth, validate(v.profile.listWorkers), c.profile.listWorkers);

router.get('/me', authenticate, c.profile.getMyProfile);
router.patch('/me', authenticate, validate(v.profile.updateProfile), c.profile.updateProfile);
router.patch('/me/account', authenticate, validate(v.profile.updateAccount), c.profile.updateAccount);
router.put('/me/portfolio', authenticate, validate(v.profile.updatePortfolio), c.profile.updatePortfolio);
router.post('/me/avatar', authenticate, uploadAvatar, c.profile.uploadAvatar);
router.post('/me/reputation/refresh', authenticate, c.profile.refreshMyStats);
router.get('/me/saved', authenticate, validate(v.profile.listSaved), c.profile.listSavedWorkers);

router.get('/:id', optionalAuth, validate(v.profile.getProfile), c.profile.getProfile);
router.get('/:id/reviews', optionalAuth, validate(v.profile.listProfileReviews), c.profile.listProfileReviews);
router.post('/:id/save', authenticate, validate(v.profile.saveWorker), c.profile.toggleSaveWorker);

module.exports = router;
