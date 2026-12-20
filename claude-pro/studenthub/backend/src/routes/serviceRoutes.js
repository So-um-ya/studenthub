'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { requireVerified } = require('../middleware/authorize');
const { writeLimiter } = require('../middleware/rateLimit');
const { uploadImages } = require('../middleware/upload');

/**
 * `/api/services` — the service marketplace (spec §13).
 *
 * Publishing requires a verified student account; browsing does not. That
 * asymmetry is the whole point of verification: anyone can look, only confirmed
 * students can trade.
 *
 * Ownership is checked inside the service layer, which already has to load the
 * document to update it — a `requireOwnerOrAdmin` guard here would mean fetching
 * the same listing twice to answer the same question.
 */

const router = Router();

router.get('/', optionalAuth, validate(v.service.listServices), c.service.listServices);
router.get('/mine', authenticate, validate(v.service.listMyServices), c.service.listMyServices);

router.post(
  '/',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.service.createService),
  c.service.createService
);
router.post('/images', authenticate, requireVerified, uploadImages, c.service.uploadServiceImages);

router.get('/:id', optionalAuth, validate(v.service.getService), c.service.getService);
router.patch('/:id', authenticate, validate(v.service.updateService), c.service.updateService);
router.patch('/:id/status', authenticate, validate(v.service.setServiceStatus), c.service.setStatus);
/** Archive, not delete — completed requests and reviews still point here. */
router.delete('/:id', authenticate, validate(v.service.getService), c.service.archiveService);

router.get('/:id/similar', optionalAuth, validate(v.service.similarServices), c.service.similarServices);
router.get(
  '/:id/reviews',
  optionalAuth,
  validate(v.engagement.listServiceReviews),
  c.service.listServiceReviews
);

module.exports = router;
