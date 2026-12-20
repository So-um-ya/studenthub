'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireVerified } = require('../middleware/authorize');
const { writeLimiter } = require('../middleware/rateLimit');

/**
 * `/api/requests` — the state machine at the centre of the marketplace.
 *
 * Every transition is its own POST rather than a `PATCH { status }`, because the
 * transitions are not interchangeable: accepting funds the escrow, delivering
 * asks for confirmation, completing releases the money. Naming them separately
 * means the router cannot be talked into an illegal jump, and the audit trail
 * reads as a sequence of decisions rather than a series of overwrites.
 *
 * Note who each one belongs to. `accept`/`reject`/`start`/`deliver` are the
 * worker's; `complete` is the customer's, and it is the only thing that releases
 * held funds. Both parties can cancel or dispute. The service resolves which
 * party the caller is and refuses the rest.
 */

const router = Router();

router.post(
  '/',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.request.createRequest),
  c.request.createRequest
);

router.get('/', authenticate, validate(v.request.listRequests), c.request.listRequests);
router.get('/counts', authenticate, c.request.requestCounts);
router.get('/:id', authenticate, validate(v.request.getRequest), c.request.getRequest);
router.get('/:id/payment', authenticate, validate(v.engagement.requestIdParam), c.request.getPayment);

router.post('/:id/accept', authenticate, validate(v.request.accept), c.request.accept);
router.post('/:id/reject', authenticate, validate(v.request.reject), c.request.reject);
router.post('/:id/start', authenticate, validate(v.request.start), c.request.start);
router.post('/:id/deliver', authenticate, validate(v.request.deliver), c.request.deliver);
/** The customer's confirmation — releases the escrow. */
router.post('/:id/complete', authenticate, validate(v.request.complete), c.request.complete);
router.post('/:id/cancel', authenticate, validate(v.request.cancel), c.request.cancel);
router.post('/:id/dispute', authenticate, validate(v.request.dispute), c.request.dispute);

module.exports = router;
