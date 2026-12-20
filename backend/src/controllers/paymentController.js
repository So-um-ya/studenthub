'use strict';

const paymentService = require('../services/paymentService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, paginated } = require('../utils/apiResponse');

/**
 * Simulated escrow (spec §19).
 *
 *   REQUEST CREATED → PAYMENT PENDING → PAYMENT HELD
 *                   → WORK COMPLETED → CUSTOMER CONFIRMS → PAYMENT RELEASED
 *
 * The money never actually moves — a `MockPaymentService` behind a provider
 * interface stands in for Razorpay/Stripe/UPI. What *is* real is the state
 * machine, the idempotency keys, the fee arithmetic and the authorisation: only
 * the customer can fund, only the customer (or an admin resolving a dispute)
 * can release, and the worker is paid from held funds rather than on trust.
 * Wiring a real gateway later means implementing one provider, not touching
 * anything in this file.
 *
 * There is no card field anywhere in this flow. `providerPayload` is whatever
 * opaque token a gateway hands back after it has handled the card itself, which
 * is exactly how a real integration keeps raw card data out of our servers.
 */

/** Fee breakdown before committing — so the UI can show it honestly up front. */
const quote = asyncHandler(async (req, res) => ok(res, paymentService.quote(req.query.amount)));

/** Fund the escrow. Customer only; idempotent per request. */
const hold = asyncHandler(async (req, res) =>
  ok(res, await paymentService.hold(req.params.id, req.userId, req.body), {
    message: 'Payment held in escrow',
  })
);

/**
 * Release held funds to the worker. This is the customer's confirmation — it is
 * also reachable through `POST /api/requests/:id/complete`, which does both in
 * one transition. Kept as its own endpoint for disputes settled after the fact.
 */
const release = asyncHandler(async (req, res) =>
  ok(res, await paymentService.release(req.params.id, req.userId, { ...req.body, role: req.user.role }), {
    message: 'Payment released',
  })
);

const refund = asyncHandler(async (req, res) =>
  ok(res, await paymentService.refund(req.params.id, req.userId, { ...req.body, role: req.user.role }), {
    message: 'Payment refunded',
  })
);

const getForRequest = asyncHandler(async (req, res) =>
  ok(res, await paymentService.getForRequest(req.params.id, req.userId, { role: req.query.role }))
);

/** The caller's own ledger, as buyer or seller. */
const listMine = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await paymentService.listMine(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/** Money in — released payments where the caller was the worker. */
const earnings = asyncHandler(async (req, res) => ok(res, await paymentService.earnings(req.userId)));

/** Money out — the same ledger from the buying side. */
const spending = asyncHandler(async (req, res) => ok(res, await paymentService.spending(req.userId)));

/**
 * Which provider is live. Returns the mock's name in development so nobody can
 * mistake a simulated release for a real one.
 */
const provider = asyncHandler(async (_req, res) => {
  const active = paymentService.provider();
  return ok(res, { name: active.name, isSimulated: active.isSimulated });
});

module.exports = {
  quote,
  hold,
  release,
  refund,
  getForRequest,
  listMine,
  earnings,
  spending,
  provider,
};
