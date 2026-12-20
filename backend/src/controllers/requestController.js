'use strict';

const requestService = require('../services/requestService');
const paymentService = require('../services/paymentService');
const recommendationService = require('../services/recommendationService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');

/**
 * Service requests — the state machine at the centre of the marketplace
 * (spec §16, §19).
 *
 *   PENDING → ACCEPTED → IN_PROGRESS → (delivered) → COMPLETED
 *      ↘ REJECTED        ↘ CANCELLED        ↘ DISPUTED
 *
 * Each transition is one endpoint, and each one is a single service call: the
 * service writes the status, appends to the append-only `timeline`, moves the
 * escrow payment, mirrors a system message into the conversation and notifies
 * the other party. Keeping that in one place is why a request can never end up
 * accepted-but-unpaid or completed-but-unreleased.
 *
 * `role` on the read endpoints disambiguates the same student acting as both
 * buyer and seller — which every StudentHub account can be.
 */

const createRequest = asyncHandler(async (req, res) => {
  const request = await requestService.createFromService(req.userId, req.body);
  recommendationService.invalidate(req.userId);
  return created(res, request, 'Request sent');
});

const listRequests = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await requestService.list(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/** Dashboard counters in one aggregation rather than six counts. */
const requestCounts = asyncHandler(async (req, res) =>
  ok(res, await requestService.counts(req.userId))
);

const getRequest = asyncHandler(async (req, res) =>
  ok(res, await requestService.getById(req.params.id, req.userId, { role: req.query.role }))
);

const accept = asyncHandler(async (req, res) =>
  ok(res, await requestService.accept(req.userId, req.params.id, req.body), {
    message: 'Request accepted',
  })
);

const reject = asyncHandler(async (req, res) =>
  ok(res, await requestService.reject(req.userId, req.params.id, req.body), {
    message: 'Request declined',
  })
);

/** The worker starts work — only valid once the payment is actually held. */
const start = asyncHandler(async (req, res) =>
  ok(res, await requestService.start(req.userId, req.params.id), { message: 'Work started' })
);

const deliver = asyncHandler(async (req, res) =>
  ok(res, await requestService.deliver(req.userId, req.params.id, req.body), {
    message: 'Marked as delivered — waiting for confirmation',
  })
);

/**
 * The customer confirms, which is the only thing that releases the held funds.
 * A worker cannot pay themselves by declaring their own work finished.
 */
const complete = asyncHandler(async (req, res) => {
  const request = await requestService.complete(req.userId, req.params.id, { role: req.query.role });
  recommendationService.invalidate(req.userId);
  return ok(res, request, { message: 'Work confirmed — payment released' });
});

const cancel = asyncHandler(async (req, res) =>
  ok(res, await requestService.cancel(req.userId, req.params.id, req.body), {
    message: 'Request cancelled',
  })
);

/** Freezes the escrow and flags the request for a moderator. */
const dispute = asyncHandler(async (req, res) =>
  ok(res, await requestService.openDispute(req.userId, req.params.id, req.body), {
    message: 'Dispute opened — a moderator will review it',
  })
);

/** The payment attached to one request, visible to both parties only. */
const getPayment = asyncHandler(async (req, res) =>
  ok(res, await paymentService.getForRequest(req.params.id, req.userId))
);

module.exports = {
  createRequest,
  listRequests,
  requestCounts,
  getRequest,
  accept,
  reject,
  start,
  deliver,
  complete,
  cancel,
  dispute,
  getPayment,
};
