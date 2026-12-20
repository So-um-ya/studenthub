'use strict';

const { Review, ServiceRequest, Service, StudentProfile } = require('../models');
const ApiError = require('../utils/ApiError');
const { reviewCard } = require('../utils/serializers');
const { stripTags, toStringArray } = require('../utils/sanitize');
const { getPagination } = require('../utils/pagination');
const { REQUEST_STATUS, NOTIFICATION_TYPES } = require('../config/constants');
const notificationService = require('./notificationService');
const reputationService = require('./reputationService');
const emitter = require('../sockets/emitter');

/**
 * Reviews and endorsements.
 *
 * Reviews are only possible against a completed request, one per reviewer, and
 * they are immutable after 24 hours. Every reputation number in the product is
 * derived from these rows — nothing is ever written by hand.
 */

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

function clampRating(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) throw ApiError.badRequest('A star rating between 1 and 5 is required');
  return Math.min(5, Math.max(1, num));
}

function sanitiseAspects(input = {}) {
  const out = {};
  for (const key of ['quality', 'communication', 'punctuality', 'value']) {
    const num = Number(input[key]);
    if (Number.isFinite(num) && num >= 1 && num <= 5) out[key] = Math.round(num);
  }
  return out;
}

/** Leave a review on a completed request. */
async function create(userId, requestId, payload = {}) {
  const request = await ServiceRequest.findById(requestId);
  if (!request) throw ApiError.notFound('Request not found');

  const isCustomer = String(request.customer) === String(userId);
  const isWorker = String(request.worker) === String(userId);
  if (!isCustomer && !isWorker) throw ApiError.forbidden('This request is not yours');
  if (request.status !== REQUEST_STATUS.COMPLETED) {
    throw ApiError.badRequest('You can review once the work is confirmed complete');
  }

  const already = await Review.findOne({ request: requestId, reviewer: userId }).select('_id');
  if (already) throw ApiError.conflict('You have already reviewed this request');

  const reviewee = isCustomer ? request.worker : request.customer;
  const direction = isCustomer ? 'CUSTOMER_TO_WORKER' : 'WORKER_TO_CUSTOMER';

  // Only skills the worker actually claims can be endorsed — no invented skills.
  let endorsedSkills = [];
  if (isCustomer) {
    const claimed = await StudentProfile.findOne({ user: reviewee }).select('skills').lean();
    const allowed = new Set((claimed?.skills || []).map((s) => s.slug));
    endorsedSkills = toStringArray(payload.endorsedSkills, { max: 8, lowercase: true }).filter((slug) =>
      allowed.has(slug)
    );
  }

  const review = await Review.create({
    request: requestId,
    reviewer: userId,
    reviewee,
    service: request.service || null,
    job: request.job || null,
    direction,
    rating: clampRating(payload.rating),
    comment: stripTags(payload.comment || '').slice(0, 1500),
    aspects: sanitiseAspects(payload.aspects),
    endorsedSkills,
  });

  await ServiceRequest.updateOne(
    { _id: requestId },
    { $set: isCustomer ? { reviewedByCustomer: true } : { reviewedByWorker: true } }
  );

  // Endorsement counters live on the profile's skill rows.
  if (endorsedSkills.length) {
    await StudentProfile.updateOne(
      { user: reviewee },
      { $inc: Object.fromEntries(endorsedSkills.map((_, i) => [`skills.$[s${i}].endorsedJobs`, 1])) },
      {
        arrayFilters: endorsedSkills.map((slug, i) => ({ [`s${i}.slug`]: slug })),
      }
    ).catch(() => {});
  }

  await reputationService.recompute(reviewee);
  if (request.service) await reputationService.recomputeService(request.service).catch(() => {});

  await notificationService.notify(reviewee, NOTIFICATION_TYPES.REVIEW_RECEIVED, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject: await subjectOf(request),
    rating: review.rating,
    revieweeId: String(reviewee),
  });
  emitter.toUser(reviewee, 'review:new', { reviewId: String(review._id) });

  await review.populate('reviewer', 'name avatarUrl isVerified');
  return reviewCard(review);
}

async function subjectOf(request) {
  if (request.service) {
    const service = await Service.findById(request.service).select('title').lean();
    if (service) return service.title;
  }
  return 'your work';
}

/** Reviews written about a student. */
async function listForUser(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { reviewee: userId, isVisible: true };
  if (query.direction) filter.direction = query.direction;
  if (query.minRating) filter.rating = { $gte: Number(query.minRating) };

  const [rows, total] = await Promise.all([
    Review.find(filter)
      .populate('reviewer', 'name avatarUrl isVerified')
      .populate('service', 'title')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments(filter),
  ]);
  return { items: rows.map(reviewCard), total, page, limit };
}

/** Reviews written by a student. */
async function listByReviewer(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 10, maxLimit: 50 });
  const [rows, total] = await Promise.all([
    Review.find({ reviewer: userId })
      .populate('reviewee', 'name avatarUrl isVerified')
      .populate('service', 'title')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments({ reviewer: userId }),
  ]);
  return { items: rows.map(reviewCard), total, page, limit };
}

async function listForService(serviceId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { service: serviceId, isVisible: true };
  const [rows, total] = await Promise.all([
    Review.find(filter)
      .populate('reviewer', 'name avatarUrl isVerified')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments(filter),
  ]);
  return { items: rows.map(reviewCard), total, page, limit };
}

/** Completed requests the viewer still owes a review on. */
async function pending(userId) {
  const requests = await ServiceRequest.find({
    status: REQUEST_STATUS.COMPLETED,
    $or: [
      { customer: userId, reviewedByCustomer: false },
      { worker: userId, reviewedByWorker: false },
    ],
  })
    .select('customer worker service job completedAt')
    .populate('service', 'title')
    .populate('job', 'title')
    .populate('customer', 'name avatarUrl')
    .populate('worker', 'name avatarUrl')
    .sort({ completedAt: -1 })
    .limit(10);

  return requests.map((r) => {
    const isCustomer = String(r.customer?._id || r.customer) === String(userId);
    const other = isCustomer ? r.worker : r.customer;
    return {
      requestId: String(r._id),
      subject: r.service?.title || r.job?.title || 'Completed work',
      role: isCustomer ? 'CUSTOMER' : 'WORKER',
      otherUser: other ? { id: String(other._id), name: other.name, avatarUrl: other.avatarUrl || null } : null,
      completedAt: r.completedAt,
    };
  });
}

/** Authors may correct a review within 24 hours; after that it is a record. */
async function update(userId, reviewId, payload = {}) {
  const review = await Review.findById(reviewId);
  if (!review) throw ApiError.notFound('Review not found');
  if (String(review.reviewer) !== String(userId)) {
    throw ApiError.forbidden('You can only edit your own review');
  }
  if (Date.now() - review.createdAt.getTime() > EDIT_WINDOW_MS) {
    throw ApiError.badRequest('Reviews can only be edited within 24 hours of posting');
  }

  if (payload.rating !== undefined) review.rating = clampRating(payload.rating);
  if (payload.comment !== undefined) review.comment = stripTags(payload.comment).slice(0, 1500);
  if (payload.aspects) review.aspects = sanitiseAspects(payload.aspects);
  await review.save();

  await reputationService.recompute(review.reviewee);
  if (review.service) await reputationService.recomputeService(review.service).catch(() => {});
  await review.populate('reviewer', 'name avatarUrl isVerified');
  return reviewCard(review);
}

/** Authors may retract within the same window. */
async function remove(userId, reviewId, { role } = {}) {
  const review = await Review.findById(reviewId);
  if (!review) throw ApiError.notFound('Review not found');
  const isAuthor = String(review.reviewer) === String(userId);
  if (!isAuthor && role !== 'ADMIN') throw ApiError.forbidden('You can only delete your own review');
  if (isAuthor && role !== 'ADMIN' && Date.now() - review.createdAt.getTime() > EDIT_WINDOW_MS) {
    throw ApiError.badRequest('Reviews can only be retracted within 24 hours of posting');
  }

  const { reviewee, service, request, direction } = review;
  await review.deleteOne();
  await ServiceRequest.updateOne(
    { _id: request },
    { $set: direction === 'CUSTOMER_TO_WORKER' ? { reviewedByCustomer: false } : { reviewedByWorker: false } }
  );
  await reputationService.recompute(reviewee);
  if (service) await reputationService.recomputeService(service).catch(() => {});
  return { deleted: true };
}

/**
 * Admin moderation: hide a review without destroying the record, then
 * recompute the reputation it was feeding (hidden reviews are excluded).
 */
async function setVisibility(reviewId, isVisible, { adminId, note } = {}) {
  const review = await Review.findById(reviewId);
  if (!review) throw ApiError.notFound('Review not found');

  const visible = Boolean(isVisible);
  review.isVisible = visible;
  review.moderation.removedBy = visible ? null : adminId || null;
  if (visible) review.moderation.isFlagged = false;
  if (note !== undefined) review.moderation.note = stripTags(note || '').slice(0, 300);
  await review.save();

  await reputationService.recompute(review.reviewee);
  if (review.service) await reputationService.recomputeService(review.service).catch(() => {});
  return reviewCard(review);
}

/** A reader flags a review; the report itself is created by reportService. */
async function flag(reviewId) {
  await Review.updateOne(
    { _id: reviewId },
    { $inc: { 'moderation.reportCount': 1 }, $set: { 'moderation.isFlagged': true } }
  );
  return { flagged: true };
}

module.exports = {
  create,
  listForUser,
  listByReviewer,
  listForService,
  pending,
  update,
  remove,
  setVisibility,
  flag,
  EDIT_WINDOW_MS,
};
