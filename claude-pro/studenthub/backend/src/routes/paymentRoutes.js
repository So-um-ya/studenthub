'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

/**
 * `/api/payments` — simulated escrow (spec §19).
 *
 * There is no card field on any route in this file, and there will not be one
 * when a real gateway is wired in: `hold` accepts an opaque `providerPayload`,
 * which is what a gateway hands back *after* it has collected the card itself.
 * Raw card data never reaches this API.
 *
 * The money routes hang off `/requests/:id` rather than a payment id because the
 * request is the thing both students can see and reason about. One request has at
 * most one payment, so addressing it by the request removes a whole class of
 * "paid the wrong invoice" mistakes.
 *
 * `GET /provider` exists so the UI can say *simulated* out loud. A demo that
 * looks like it moved real money is a worse demo.
 */

const router = Router();

/** Platform fee preview before committing — pure arithmetic, no writes. */
router.get('/quote', authenticate, validate(v.engagement.quotePayment), c.payment.quote);

router.get('/', authenticate, validate(v.engagement.listPayments), c.payment.listMine);
router.get('/earnings', authenticate, c.payment.earnings);
router.get('/spending', authenticate, c.payment.spending);
router.get('/provider', authenticate, c.payment.provider);

router.get('/requests/:id', authenticate, validate(v.engagement.requestIdParam), c.payment.getForRequest);

/** Customer funds the escrow. Idempotent per request, so a double-click is safe. */
router.post(
  '/requests/:id/hold',
  authenticate,
  writeLimiter,
  validate(v.engagement.holdPayment),
  c.payment.hold
);
/** Customer confirms the work — the only path that pays the worker. */
router.post(
  '/requests/:id/release',
  authenticate,
  writeLimiter,
  validate(v.engagement.releasePayment),
  c.payment.release
);
router.post(
  '/requests/:id/refund',
  authenticate,
  writeLimiter,
  validate(v.engagement.refundPayment),
  c.payment.refund
);

module.exports = router;
