'use strict';

const crypto = require('crypto');
const { Types } = require('mongoose');
const { Payment, ServiceRequest } = require('../models');
const ApiError = require('../utils/ApiError');
const { paymentCard } = require('../utils/serializers');
const { getPagination } = require('../utils/pagination');
const { PAYMENT_STATUS, REQUEST_STATUS, NOTIFICATION_TYPES } = require('../config/constants');
const env = require('../config/env');
const logger = require('../config/logger');
const { getProvider } = require('./payments');
const notificationService = require('./notificationService');

/**
 * Escrow orchestration on top of whichever PaymentService is configured.
 *
 * Lifecycle (spec §19):
 *   REQUEST CREATED → PENDING → HELD → (work completed + customer confirms) → RELEASED
 *                                   ↘ CANCELLED / REFUNDED
 *
 * SECURITY: this layer only ever sees amounts and opaque provider references.
 * No card, UPI or bank detail enters the request body, the database or the logs.
 */

function feeFor(amount) {
  const percent = Number(env.payments.platformFeePercent) || 0;
  return Math.round(((amount * percent) / 100) * 100) / 100;
}

/** Deterministic per-request key so a double-click cannot double-charge. */
function idempotencyKey(requestId, action) {
  return crypto
    .createHash('sha256')
    .update(`${requestId}:${action}`)
    .digest('hex')
    .slice(0, 40);
}

function quote(amount) {
  const gross = Math.max(0, Number(amount) || 0);
  const platformFee = feeFor(gross);
  return { amount: gross, platformFee, netAmount: Math.max(0, gross - platformFee) };
}

/**
 * Create the payment record for a request. Idempotent: calling it twice
 * returns the existing record rather than creating a second charge.
 */
async function createForRequest(request, { by } = {}) {
  const existing = await Payment.findOne({ request: request._id });
  if (existing) return existing;

  const provider = getProvider();
  const { amount, platformFee, netAmount } = quote(request.agreedPrice?.amount);
  const key = idempotencyKey(request._id, 'order');

  const order = await provider.createOrder({
    amount,
    currency: request.agreedPrice?.currency || 'INR',
    requestId: String(request._id),
    idempotencyKey: key,
    metadata: { customer: String(request.customer), worker: String(request.worker) },
  });

  const payment = await Payment.create({
    request: request._id,
    customer: request.customer,
    worker: request.worker,
    amount,
    currency: request.agreedPrice?.currency || 'INR',
    platformFee,
    netAmount,
    status: PAYMENT_STATUS.PENDING,
    provider: provider.name,
    providerOrderId: order.providerOrderId || null,
    idempotencyKey: key,
    isSimulated: provider.isSimulated,
    isDemo: Boolean(request.isDemo),
    events: [{ status: PAYMENT_STATUS.PENDING, by: by || request.customer, note: 'Awaiting payment' }],
  });

  await ServiceRequest.updateOne({ _id: request._id }, { $set: { payment: payment._id } });
  return payment;
}

/** Load a payment and assert the viewer is a party to it (or an admin). */
async function loadForParty(requestId, userId, { role } = {}) {
  const payment = await Payment.findOne({ request: requestId });
  if (!payment) throw ApiError.notFound('No payment exists for this request yet');

  const isCustomer = String(payment.customer) === String(userId);
  const isWorker = String(payment.worker) === String(userId);
  if (!isCustomer && !isWorker && role !== 'ADMIN') {
    throw ApiError.forbidden('This payment belongs to another request');
  }
  return { payment, isCustomer, isWorker };
}

/**
 * Customer funds escrow. In the simulated provider this succeeds instantly;
 * with a real gateway the client would first complete checkout and pass the
 * provider's signed result through `providerPayload`.
 */
async function hold(requestId, userId, { providerPayload, signature } = {}) {
  const { payment, isCustomer } = await loadForParty(requestId, userId);
  if (!isCustomer) throw ApiError.forbidden('Only the customer can fund this request');

  if (payment.status === PAYMENT_STATUS.HELD) return paymentCard(payment);
  if (![PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED].includes(payment.status)) {
    throw ApiError.badRequest(`This payment is already ${payment.status.toLowerCase()}`);
  }

  const request = await ServiceRequest.findById(requestId).select('status service job agreedPrice worker customer');
  if (!request) throw ApiError.notFound('Request not found');
  if ([REQUEST_STATUS.REJECTED, REQUEST_STATUS.CANCELLED].includes(request.status)) {
    throw ApiError.badRequest('This request is no longer active');
  }

  const provider = getProvider();
  if (providerPayload && !(await provider.verifyCallback(providerPayload, signature))) {
    throw ApiError.badRequest('Payment verification failed');
  }

  try {
    const result = await provider.capture({
      amount: payment.amount,
      currency: payment.currency,
      providerOrderId: payment.providerOrderId,
      idempotencyKey: idempotencyKey(requestId, 'capture'),
    });
    payment.providerRef = result.providerRef || payment.providerRef;
    payment.record(PAYMENT_STATUS.HELD, {
      by: userId,
      note: 'Funds held in escrow',
      providerRef: result.providerRef,
    });
    await payment.save();
  } catch (err) {
    payment.record(PAYMENT_STATUS.FAILED, { by: userId, note: 'Provider capture failed' });
    payment.failureReason = String(err.message).slice(0, 300);
    await payment.save();
    logger.error(`payment capture failed for request ${requestId}: ${err.message}`);
    throw ApiError.serviceUnavailable('Payment could not be processed. Please try again.');
  }

  await notifyBoth(payment, PAYMENT_STATUS.HELD, userId, 'Payment is held safely until the work is confirmed');
  return paymentCard(payment);
}

/**
 * Release escrow to the worker. Triggered by the customer confirming
 * completion (or by an admin resolving a dispute).
 */
async function release(requestId, userId, { role, note } = {}) {
  const { payment, isCustomer } = await loadForParty(requestId, userId, { role });
  if (!isCustomer && role !== 'ADMIN') {
    throw ApiError.forbidden('Only the customer can release the payment');
  }
  if (payment.status === PAYMENT_STATUS.RELEASED) return paymentCard(payment);
  if (payment.status !== PAYMENT_STATUS.HELD) {
    throw ApiError.badRequest('Only held payments can be released');
  }

  const provider = getProvider();
  const result = await provider.release({
    providerRef: payment.providerRef,
    netAmount: payment.netAmount,
    idempotencyKey: idempotencyKey(requestId, 'release'),
  });
  payment.record(PAYMENT_STATUS.RELEASED, {
    by: userId,
    note: note || 'Released to worker',
    providerRef: result.transferRef || result.providerRef,
  });
  await payment.save();

  await notifyBoth(payment, PAYMENT_STATUS.RELEASED, userId, 'Payment released to the worker');
  return paymentCard(payment);
}

/** Refund escrow to the customer (cancellation or dispute resolution). */
async function refund(requestId, userId, { role, reason } = {}) {
  const { payment, isWorker } = await loadForParty(requestId, userId, { role });
  if (!isWorker && role !== 'ADMIN') {
    throw ApiError.forbidden('Only the worker or an admin can refund a held payment');
  }
  if (payment.status === PAYMENT_STATUS.REFUNDED) return paymentCard(payment);
  if (![PAYMENT_STATUS.HELD, PAYMENT_STATUS.PENDING].includes(payment.status)) {
    throw ApiError.badRequest('Only pending or held payments can be refunded');
  }

  const provider = getProvider();
  if (payment.status === PAYMENT_STATUS.HELD) {
    await provider.refund({
      providerRef: payment.providerRef,
      amount: payment.amount,
      idempotencyKey: idempotencyKey(requestId, 'refund'),
    });
  }
  payment.record(PAYMENT_STATUS.REFUNDED, { by: userId, note: reason || 'Refunded to customer' });
  await payment.save();

  await notifyBoth(payment, PAYMENT_STATUS.REFUNDED, userId, reason || 'Payment refunded to the customer');
  return paymentCard(payment);
}

/** Cancel an unfunded payment (request withdrawn before anyone paid). */
async function cancel(requestId, userId, { note } = {}) {
  const payment = await Payment.findOne({ request: requestId });
  if (!payment) return null;
  if ([PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.REFUNDED].includes(payment.status)) return paymentCard(payment);
  if (payment.status === PAYMENT_STATUS.HELD) {
    return refund(requestId, userId, { role: 'ADMIN', reason: note || 'Request cancelled' });
  }
  payment.record(PAYMENT_STATUS.CANCELLED, { by: userId, note: note || 'Request cancelled' });
  await payment.save();
  return paymentCard(payment);
}

async function notifyBoth(payment, status, actorId, body) {
  const actorName = await notificationService.actorName(actorId);
  const ctx = {
    status,
    body,
    subject: 'your request',
    requestId: String(payment.request),
    actorId,
    actorName,
    data: { paymentId: String(payment._id), amount: payment.amount, currency: payment.currency },
  };
  await notificationService.notifyMany([payment.customer, payment.worker], NOTIFICATION_TYPES.PAYMENT_STATUS, ctx);
}

async function getForRequest(requestId, userId, { role } = {}) {
  const { payment } = await loadForParty(requestId, userId, { role });
  return paymentCard(payment);
}

/** The signed-in student's payment history, both as customer and as worker. */
async function listMine(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const side = query.role === 'WORKER' ? { worker: userId } : query.role === 'CUSTOMER' ? { customer: userId } : { $or: [{ customer: userId }, { worker: userId }] };
  const filter = { ...side };
  if (query.status) filter.status = query.status;

  const [rows, total] = await Promise.all([
    Payment.find(filter)
      .populate({ path: 'request', select: 'service job status', populate: { path: 'service', select: 'title' } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  const items = rows.map((p) => ({
    ...paymentCard(p),
    role: String(p.worker) === String(userId) ? 'WORKER' : 'CUSTOMER',
    requestId: p.request ? String(p.request._id || p.request) : null,
    subject: p.request?.service?.title || null,
  }));
  return { items, total, page, limit };
}

/** Earnings summary for the worker dashboard. */
async function earnings(userId) {
  const rows = await Payment.aggregate([
    { $match: { worker: new Types.ObjectId(String(userId)) } },
    { $group: { _id: '$status', total: { $sum: '$netAmount' }, count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(rows.map((r) => [r._id, { total: r.total, count: r.count }]));
  return {
    released: byStatus[PAYMENT_STATUS.RELEASED]?.total || 0,
    inEscrow: byStatus[PAYMENT_STATUS.HELD]?.total || 0,
    pending: byStatus[PAYMENT_STATUS.PENDING]?.total || 0,
    refunded: byStatus[PAYMENT_STATUS.REFUNDED]?.total || 0,
    completedCount: byStatus[PAYMENT_STATUS.RELEASED]?.count || 0,
    currency: 'INR',
    isSimulated: getProvider().isSimulated,
  };
}

/** Spend summary for the customer dashboard. */
async function spending(userId) {
  const rows = await Payment.aggregate([
    { $match: { customer: new Types.ObjectId(String(userId)) } },
    { $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(rows.map((r) => [r._id, { total: r.total, count: r.count }]));
  return {
    spent: byStatus[PAYMENT_STATUS.RELEASED]?.total || 0,
    inEscrow: byStatus[PAYMENT_STATUS.HELD]?.total || 0,
    refunded: byStatus[PAYMENT_STATUS.REFUNDED]?.total || 0,
    currency: 'INR',
  };
}

module.exports = {
  quote,
  feeFor,
  createForRequest,
  hold,
  release,
  refund,
  cancel,
  getForRequest,
  listMine,
  earnings,
  spending,
  provider: getProvider,
};
