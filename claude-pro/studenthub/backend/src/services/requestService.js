'use strict';

const { Types } = require('mongoose');
const { ServiceRequest, Service, JobPost, JobApplication, User, Review } = require('../models');
const ApiError = require('../utils/ApiError');
const { requestCard } = require('../utils/serializers');
const { stripTags, isObjectId } = require('../utils/sanitize');
const { getPagination } = require('../utils/pagination');
const {
  REQUEST_STATUS,
  SERVICE_STATUS,
  JOB_STATUS,
  PAYMENT_STATUS,
  PRICING_TYPES,
  TIME_SLOTS,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const notificationService = require('./notificationService');
const messageService = require('./messageService');
const paymentService = require('./paymentService');
const reputationService = require('./reputationService');
const jobService = require('./jobService');
const emitter = require('../sockets/emitter');
const logger = require('../config/logger');

/**
 * Service requests — the contract between a customer and a worker.
 *
 * This is the only module allowed to move a request between states. Every
 * transition is appended to `timeline`, mirrored into the conversation as a
 * system message, and reflected in the escrow payment, so the three views of
 * a deal can never disagree.
 *
 * PENDING → ACCEPTED → IN_PROGRESS → COMPLETED
 *        ↘ REJECTED   ↘ CANCELLED   ↘ DISPUTED → COMPLETED | CANCELLED
 */

const ACTIVE_STATUSES = [REQUEST_STATUS.PENDING, REQUEST_STATUS.ACCEPTED, REQUEST_STATUS.IN_PROGRESS];

const POPULATE = [
  { path: 'customer', select: 'name avatarUrl isVerified college isDemo' },
  { path: 'worker', select: 'name avatarUrl isVerified college isDemo' },
  { path: 'service', select: 'title price category categorySlug coverImageUrl owner' },
  { path: 'job', select: 'title budget category categorySlug owner status' },
  { path: 'payment' },
];

function futureDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Derive the price both sides are agreeing to, from the service or the job. */
function agreedPriceFor({ service, job, application, payload }) {
  if (application) {
    return {
      amount: Math.max(0, Number(application.proposedPrice) || 0),
      currency: application.currency || 'INR',
      type: PRICING_TYPES.FIXED,
      hours: null,
    };
  }
  if (service) {
    const type = service.price?.type || PRICING_TYPES.FIXED;
    const hours = type === PRICING_TYPES.HOURLY
      ? Math.max(service.price?.minHours || 1, Number(payload?.hours) || service.price?.minHours || 1)
      : null;
    const base = Number(service.price?.amount) || 0;
    // NEGOTIABLE lets the customer propose, but never below zero.
    const proposed = type === PRICING_TYPES.NEGOTIABLE ? Number(payload?.proposedPrice) : NaN;
    const amount = Number.isFinite(proposed) && proposed > 0 ? proposed : base * (hours || 1);
    return {
      amount: Math.max(0, Math.min(1000000, amount)),
      currency: service.price?.currency || 'INR',
      type,
      hours,
    };
  }
  const budget = job?.budget || {};
  const amount = Number(payload?.proposedPrice) || Number(budget.max) || Number(budget.min) || 0;
  return { amount: Math.max(0, amount), currency: budget.currency || 'INR', type: PRICING_TYPES.FIXED, hours: null };
}

/** Customer requests a published service. */
async function createFromService(customerId, payload = {}) {
  if (!isObjectId(payload.serviceId)) throw ApiError.badRequest('A service is required');

  const service = await Service.findById(payload.serviceId).select(
    'owner title price status availability college'
  );
  if (!service) throw ApiError.notFound('Service not found');
  if (service.status !== SERVICE_STATUS.ACTIVE) {
    throw ApiError.badRequest('This service is not accepting requests right now');
  }
  if (String(service.owner) === String(customerId)) {
    throw ApiError.badRequest('You cannot request your own service');
  }

  const worker = await User.findById(service.owner).select('accountStatus name');
  if (!worker || worker.accountStatus === 'BANNED') throw ApiError.notFound('This student is unavailable');

  const duplicate = await ServiceRequest.findOne({
    customer: customerId,
    service: service._id,
    status: { $in: [REQUEST_STATUS.PENDING, REQUEST_STATUS.ACCEPTED] },
  }).select('_id');
  if (duplicate) {
    throw ApiError.conflict('You already have an open request for this service');
  }

  const request = await ServiceRequest.create({
    customer: customerId,
    worker: service.owner,
    service: service._id,
    message: stripTags(payload.message || '').slice(0, 2000),
    preferredDate: futureDate(payload.preferredDate),
    preferredTime: TIME_SLOTS.includes(payload.preferredTime) ? payload.preferredTime : null,
    agreedPrice: agreedPriceFor({ service, payload }),
    source: ['AI_SEARCH', 'BROWSE', 'RECOMMENDATION', 'DIRECT'].includes(payload.source)
      ? payload.source
      : 'DIRECT',
    matchScore: Number.isFinite(Number(payload.matchScore)) ? Number(payload.matchScore) : null,
    timeline: [{ status: REQUEST_STATUS.PENDING, by: customerId, note: 'Request created' }],
  });

  await afterCreate(request, { subject: service.title });
  Service.updateOne({ _id: service._id }, { $inc: { 'stats.requests': 1 } }).catch(() => {});
  return getById(request._id, customerId);
}

/** Job owner accepts an application → the contract is born. */
async function createFromApplication(ownerId, applicationId, { note } = {}) {
  const application = await JobApplication.findById(applicationId).populate('job', 'owner title budget status');
  if (!application) throw ApiError.notFound('Application not found');
  if (String(application.jobOwner) !== String(ownerId)) {
    throw ApiError.forbidden('Only the job owner can accept applications');
  }
  if (application.status === 'ACCEPTED' && application.request) {
    return getById(application.request, ownerId);
  }
  if (application.status !== 'PENDING' && application.status !== 'SHORTLISTED') {
    throw ApiError.badRequest(`This application is already ${application.status.toLowerCase()}`);
  }
  const job = application.job;
  if (!job || job.status !== JOB_STATUS.OPEN) {
    throw ApiError.badRequest('This job is no longer open');
  }

  const request = await ServiceRequest.create({
    customer: ownerId,
    worker: application.applicant,
    job: job._id,
    service: application.service || null,
    application: application._id,
    message: stripTags(note || application.coverLetter || '').slice(0, 2000),
    agreedPrice: agreedPriceFor({ job, application }),
    status: REQUEST_STATUS.ACCEPTED,
    source: 'JOB_APPLICATION',
    matchScore: application.matchScore ?? null,
    respondedAt: new Date(),
    timeline: [
      { status: REQUEST_STATUS.PENDING, by: ownerId, note: 'Application accepted' },
      { status: REQUEST_STATUS.ACCEPTED, by: ownerId, note: 'Contract created' },
    ],
  });

  application.status = 'ACCEPTED';
  application.request = request._id;
  application.decidedAt = new Date();
  if (note) application.ownerNote = stripTags(note).slice(0, 500);
  await application.save();

  await JobPost.updateOne(
    { _id: job._id },
    {
      $set: {
        status: JOB_STATUS.IN_PROGRESS,
        assignedWorker: application.applicant,
        acceptedApplication: application._id,
        linkedRequest: request._id,
      },
    }
  );

  // Everyone else in the running is told, once.
  const others = await JobApplication.find({
    job: job._id,
    _id: { $ne: application._id },
    status: { $in: ['PENDING', 'SHORTLISTED'] },
  }).select('applicant');
  await JobApplication.updateMany(
    { job: job._id, _id: { $ne: application._id }, status: { $in: ['PENDING', 'SHORTLISTED'] } },
    { $set: { status: 'REJECTED', decidedAt: new Date() } }
  );
  await notificationService.notifyMany(
    others.map((a) => a.applicant),
    NOTIFICATION_TYPES.JOB_APPLICATION_REJECTED,
    { subject: job.title, jobId: String(job._id) }
  );

  await afterCreate(request, { subject: job.title, event: 'REQUEST_ACCEPTED' });
  await notificationService.notify(application.applicant, NOTIFICATION_TYPES.JOB_APPLICATION_ACCEPTED, {
    actorId: ownerId,
    actorName: await notificationService.actorName(ownerId),
    subject: job.title,
    requestId: String(request._id),
  });
  return getById(request._id, ownerId);
}

/** Shared post-create work: escrow record, conversation, notification. */
async function afterCreate(request, { subject, event = 'REQUEST_CREATED' } = {}) {
  try {
    const payment = await paymentService.createForRequest(request);
    request.payment = payment._id;
  } catch (err) {
    logger.error(`payment record failed for request ${request._id}: ${err.message}`);
  }

  const conversation = await messageService.conversationForRequest(request, event);
  request.conversation = conversation._id;
  await request.save();

  await notificationService.notify(request.worker, NOTIFICATION_TYPES.REQUEST_CREATED, {
    actorId: request.customer,
    actorName: await notificationService.actorName(request.customer),
    subject,
    requestId: String(request._id),
  });
  emitter.toUser(request.worker, 'request:new', { requestId: String(request._id) });
  return request;
}

/** Load a request the viewer is party to. */
async function loadForParty(requestId, userId, { role } = {}) {
  const request = await ServiceRequest.findById(requestId);
  if (!request) throw ApiError.notFound('Request not found');
  const isCustomer = String(request.customer) === String(userId);
  const isWorker = String(request.worker) === String(userId);
  if (!isCustomer && !isWorker && role !== 'ADMIN') {
    throw ApiError.forbidden('This request is not yours');
  }
  return { request, isCustomer, isWorker };
}

async function subjectOf(request) {
  if (request.service) {
    const service = await Service.findById(request.service).select('title').lean();
    if (service) return service.title;
  }
  if (request.job) {
    const job = await JobPost.findById(request.job).select('title').lean();
    if (job) return job.title;
  }
  return 'your request';
}

/** Worker accepts. */
async function accept(userId, requestId, { note } = {}) {
  const { request, isWorker } = await loadForParty(requestId, userId);
  if (!isWorker) throw ApiError.forbidden('Only the worker can accept this request');
  if (request.status !== REQUEST_STATUS.PENDING) {
    throw ApiError.badRequest(`This request is already ${request.status.toLowerCase()}`);
  }

  request.transition(REQUEST_STATUS.ACCEPTED, userId, stripTags(note || '').slice(0, 500));
  request.respondedAt = new Date();
  await request.save();

  const subject = await subjectOf(request);
  const conversation = await messageService.conversationForRequest(request, 'REQUEST_ACCEPTED');
  if (!request.conversation) {
    request.conversation = conversation._id;
    await request.save();
  }
  await notificationService.notify(request.customer, NOTIFICATION_TYPES.REQUEST_ACCEPTED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject,
    requestId: String(request._id),
  });
  emitter.toUser(request.customer, 'request:updated', { requestId: String(request._id), status: request.status });
  reputationService.recompute(userId).catch(() => {});
  return getById(request._id, userId);
}

/** Worker declines. */
async function reject(userId, requestId, { reason } = {}) {
  const { request, isWorker } = await loadForParty(requestId, userId);
  if (!isWorker) throw ApiError.forbidden('Only the worker can decline this request');
  if (request.status !== REQUEST_STATUS.PENDING) {
    throw ApiError.badRequest(`This request is already ${request.status.toLowerCase()}`);
  }

  request.transition(REQUEST_STATUS.REJECTED, userId, stripTags(reason || '').slice(0, 500));
  request.respondedAt = new Date();
  await request.save();
  await paymentService.cancel(request._id, userId, { note: 'Request declined' }).catch(() => {});

  const subject = await subjectOf(request);
  if (request.conversation) {
    const conversation = { _id: request.conversation };
    await messageService.postSystemMessage(conversation, userId, request.customer, 'REQUEST_REJECTED');
  }
  await notificationService.notify(request.customer, NOTIFICATION_TYPES.REQUEST_REJECTED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject,
    requestId: String(request._id),
  });
  emitter.toUser(request.customer, 'request:updated', { requestId: String(request._id), status: request.status });
  reputationService.recompute(userId).catch(() => {});
  return getById(request._id, userId);
}

/** Work starts — escrow must be funded first. */
async function start(userId, requestId) {
  const { request, isWorker } = await loadForParty(requestId, userId);
  if (!isWorker) throw ApiError.forbidden('Only the worker can start the work');
  if (request.status !== REQUEST_STATUS.ACCEPTED) {
    throw ApiError.badRequest('Only an accepted request can be started');
  }

  const payment = await paymentService.getForRequest(request._id, userId).catch(() => null);
  if (payment && payment.status !== PAYMENT_STATUS.HELD) {
    throw ApiError.badRequest('Waiting for the customer to fund the escrow before work begins');
  }

  request.transition(REQUEST_STATUS.IN_PROGRESS, userId, 'Work started');
  request.startedAt = new Date();
  await request.save();
  emitter.toUser(request.customer, 'request:updated', { requestId: String(request._id), status: request.status });
  return getById(request._id, userId);
}

/** Worker says the work is done; the customer still has to confirm. */
async function deliver(userId, requestId, { note } = {}) {
  const { request, isWorker } = await loadForParty(requestId, userId);
  if (!isWorker) throw ApiError.forbidden('Only the worker can mark work as delivered');
  if (![REQUEST_STATUS.IN_PROGRESS, REQUEST_STATUS.ACCEPTED].includes(request.status)) {
    throw ApiError.badRequest('Only active work can be delivered');
  }

  request.deliveredAt = new Date();
  if (request.status === REQUEST_STATUS.ACCEPTED) {
    request.transition(REQUEST_STATUS.IN_PROGRESS, userId, 'Work delivered');
    request.startedAt = request.startedAt || new Date();
  } else {
    request.timeline.push({ status: REQUEST_STATUS.IN_PROGRESS, by: userId, note: 'Work delivered', at: new Date() });
  }
  await request.save();

  if (request.conversation) {
    await messageService.postSystemMessage(
      { _id: request.conversation },
      userId,
      request.customer,
      'WORK_DELIVERED',
      stripTags(note || '').slice(0, 200)
    );
  }
  await notificationService.notify(request.customer, NOTIFICATION_TYPES.REQUEST_COMPLETED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject: await subjectOf(request),
    requestId: String(request._id),
  });
  emitter.toUser(request.customer, 'request:updated', { requestId: String(request._id), status: request.status });
  return getById(request._id, userId);
}

/** Customer confirms completion → escrow releases. */
async function complete(userId, requestId, { role } = {}) {
  const { request, isCustomer } = await loadForParty(requestId, userId, { role });
  if (!isCustomer && role !== 'ADMIN') {
    throw ApiError.forbidden('Only the customer can confirm the work is complete');
  }
  if (request.status === REQUEST_STATUS.COMPLETED) return getById(request._id, userId);
  if (![REQUEST_STATUS.IN_PROGRESS, REQUEST_STATUS.ACCEPTED, REQUEST_STATUS.DISPUTED].includes(request.status)) {
    throw ApiError.badRequest('Only active work can be completed');
  }

  request.transition(REQUEST_STATUS.COMPLETED, userId, 'Customer confirmed completion');
  request.completedAt = new Date();
  if (request.dispute?.isOpen) {
    request.dispute.isOpen = false;
    request.dispute.resolvedAt = new Date();
    request.dispute.resolvedBy = userId;
  }
  await request.save();

  // Release escrow; a payment failure must not block completion.
  await paymentService.release(request._id, userId, { role: 'ADMIN', note: 'Work confirmed' }).catch((err) => {
    logger.warn(`escrow release failed for request ${request._id}: ${err.message}`);
  });

  if (request.conversation) {
    await messageService.postSystemMessage({ _id: request.conversation }, userId, request.worker, 'REQUEST_COMPLETED');
    await messageService.postSystemMessage({ _id: request.conversation }, userId, request.worker, 'PAYMENT_RELEASED');
  }
  if (request.job) await jobService.markCompleted(request.job).catch(() => {});
  if (request.service) {
    Service.updateOne({ _id: request.service }, { $inc: { 'stats.completed': 1 } }).catch(() => {});
  }

  await notificationService.notify(request.worker, NOTIFICATION_TYPES.REQUEST_COMPLETED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject: await subjectOf(request),
    requestId: String(request._id),
  });
  emitter.toUser(request.worker, 'request:updated', { requestId: String(request._id), status: request.status });

  // Reputation is derived, so recompute both sides from the record.
  Promise.all([
    reputationService.recompute(request.worker),
    reputationService.recompute(request.customer),
  ]).catch(() => {});
  return getById(request._id, userId);
}

/** Either party cancels while the deal is still open. */
async function cancel(userId, requestId, { reason, role } = {}) {
  const { request } = await loadForParty(requestId, userId, { role });
  if (!ACTIVE_STATUSES.includes(request.status) && request.status !== REQUEST_STATUS.DISPUTED) {
    throw ApiError.badRequest(`A ${request.status.toLowerCase()} request cannot be cancelled`);
  }

  request.transition(REQUEST_STATUS.CANCELLED, userId, stripTags(reason || '').slice(0, 500));
  request.cancelledAt = new Date();
  request.cancelledBy = userId;
  request.cancellationReason = stripTags(reason || '').slice(0, 500);
  if (request.dispute?.isOpen) {
    request.dispute.isOpen = false;
    request.dispute.resolvedAt = new Date();
    request.dispute.resolvedBy = userId;
  }
  await request.save();

  await paymentService.cancel(request._id, userId, { note: reason || 'Request cancelled' }).catch(() => {});

  // A cancelled job goes back on the market.
  if (request.job) {
    await JobPost.updateOne(
      { _id: request.job, status: JOB_STATUS.IN_PROGRESS },
      { $set: { status: JOB_STATUS.OPEN, assignedWorker: null, acceptedApplication: null, linkedRequest: null } }
    ).catch(() => {});
  }

  const other = String(request.customer) === String(userId) ? request.worker : request.customer;
  await notificationService.notify(other, NOTIFICATION_TYPES.REQUEST_REJECTED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject: await subjectOf(request),
    requestId: String(request._id),
  });
  emitter.toUser(other, 'request:updated', { requestId: String(request._id), status: request.status });
  Promise.all([
    reputationService.recompute(request.worker),
    reputationService.recompute(request.customer),
  ]).catch(() => {});
  return getById(request._id, userId);
}

/** Escalate to admin review; escrow stays held. */
async function openDispute(userId, requestId, { reason }) {
  const { request } = await loadForParty(requestId, userId);
  if (![REQUEST_STATUS.IN_PROGRESS, REQUEST_STATUS.ACCEPTED, REQUEST_STATUS.COMPLETED].includes(request.status)) {
    throw ApiError.badRequest('Only an active or just-completed request can be disputed');
  }
  if (request.dispute?.isOpen) throw ApiError.conflict('A dispute is already open on this request');

  request.dispute = {
    isOpen: true,
    openedBy: userId,
    reason: stripTags(reason || '').slice(0, 1000),
    openedAt: new Date(),
  };
  if (request.status !== REQUEST_STATUS.COMPLETED) {
    request.transition(REQUEST_STATUS.DISPUTED, userId, 'Dispute opened');
  }
  await request.save();

  const other = String(request.customer) === String(userId) ? request.worker : request.customer;
  await notificationService.notify(other, NOTIFICATION_TYPES.ADMIN_ACTION, {
    actorId: userId,
    title: 'A dispute was opened',
    body: 'An admin will review this request. Escrow stays held until it is resolved.',
    data: { requestId: String(request._id) },
  });
  return getById(request._id, userId);
}

async function getById(requestId, userId, { role } = {}) {
  const request = await ServiceRequest.findById(requestId).populate(POPULATE);
  if (!request) throw ApiError.notFound('Request not found');
  const isParty =
    String(request.customer?._id || request.customer) === String(userId) ||
    String(request.worker?._id || request.worker) === String(userId);
  if (!isParty && role !== 'ADMIN') throw ApiError.forbidden('This request is not yours');

  const card = requestCard(request, { viewerId: userId });
  const reviews = await Review.find({ request: requestId }).select('reviewer direction rating').lean();
  card.reviews = reviews.map((r) => ({
    reviewerId: String(r.reviewer),
    direction: r.direction,
    rating: r.rating,
  }));
  card.canReview =
    request.status === REQUEST_STATUS.COMPLETED &&
    !reviews.some((r) => String(r.reviewer) === String(userId));
  return card;
}

/** The requests list, filtered by which side the viewer is on. */
async function list(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 15, maxLimit: 50 });
  const filter = {};
  if (query.role === 'CUSTOMER') filter.customer = userId;
  else if (query.role === 'WORKER') filter.worker = userId;
  else filter.$or = [{ customer: userId }, { worker: userId }];

  if (query.status) filter.status = query.status;
  else if (String(query.active) === 'true') filter.status = { $in: ACTIVE_STATUSES };

  const [rows, total] = await Promise.all([
    ServiceRequest.find(filter).populate(POPULATE).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    ServiceRequest.countDocuments(filter),
  ]);
  return { items: rows.map((r) => requestCard(r, { viewerId: userId })), total, page, limit };
}

/** Dashboard counters, one aggregation instead of six counts. */
async function counts(userId) {
  const id = new Types.ObjectId(String(userId));
  const rows = await ServiceRequest.aggregate([
    { $match: { $or: [{ customer: id }, { worker: id }] } },
    {
      $group: {
        _id: { status: '$status', role: { $cond: [{ $eq: ['$worker', id] }, 'WORKER', 'CUSTOMER'] } },
        count: { $sum: 1 },
      },
    },
  ]);
  const result = { asWorker: {}, asCustomer: {}, activeTotal: 0 };
  for (const row of rows) {
    const bucket = row._id.role === 'WORKER' ? result.asWorker : result.asCustomer;
    bucket[row._id.status] = row.count;
    if (ACTIVE_STATUSES.includes(row._id.status)) result.activeTotal += row.count;
  }
  return result;
}

module.exports = {
  createFromService,
  createFromApplication,
  accept,
  reject,
  start,
  deliver,
  complete,
  cancel,
  openDispute,
  getById,
  list,
  counts,
  loadForParty,
  agreedPriceFor,
  ACTIVE_STATUSES,
};
