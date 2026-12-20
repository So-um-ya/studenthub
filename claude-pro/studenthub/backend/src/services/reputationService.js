'use strict';

const { Review, ServiceRequest, StudentProfile, Rating, Service, Message } = require('../models');
const logger = require('../config/logger');
const { REQUEST_STATUS } = require('../config/constants');

/**
 * Derives every reputation number from immutable source records.
 *
 * Reviews and requests are the truth; `StudentProfile.stats` and the `ratings`
 * collection are caches that search/ranking read. Recompute is idempotent, so
 * it can safely be called after any relevant event (or from a nightly job).
 */

/** Average rating + count + distribution + aspect averages, per direction. */
async function aggregateReviews(userId) {
  const rows = await Review.aggregate([
    { $match: { reviewee: userId, isVisible: true } },
    {
      $group: {
        _id: '$direction',
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
        r1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
        r2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
        r3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
        r4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
        r5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
        quality: { $avg: '$aspects.quality' },
        communication: { $avg: '$aspects.communication' },
        punctuality: { $avg: '$aspects.punctuality' },
        value: { $avg: '$aspects.value' },
      },
    },
  ]);

  const byDirection = Object.fromEntries(rows.map((r) => [r._id, r]));
  return {
    worker: byDirection.CUSTOMER_TO_WORKER || null,
    customer: byDirection.WORKER_TO_CUSTOMER || null,
  };
}

/** Counts of every request state where the user acted as the worker. */
async function aggregateRequests(userId) {
  const rows = await ServiceRequest.aggregate([
    { $match: { worker: userId } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(rows.map((r) => [r._id, r.count]));

  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const completed = byStatus[REQUEST_STATUS.COMPLETED] || 0;
  const cancelled = byStatus[REQUEST_STATUS.CANCELLED] || 0;
  const rejected = byStatus[REQUEST_STATUS.REJECTED] || 0;
  const accepted =
    completed +
    (byStatus[REQUEST_STATUS.ACCEPTED] || 0) +
    (byStatus[REQUEST_STATUS.IN_PROGRESS] || 0) +
    (byStatus[REQUEST_STATUS.DISPUTED] || 0);

  // Response rate: share of requests the worker actually answered.
  const responded = accepted + rejected;
  const responseRate = total ? Math.round((responded / total) * 100) : 0;
  // Completion rate: of the work they took on, how much they finished.
  const engaged = completed + cancelled;
  const completionRate = engaged ? Math.round((completed / engaged) * 100) : 0;

  return { total, completed, cancelled, accepted, responseRate, completionRate };
}

/** Median-ish average minutes between request creation and first response. */
async function averageResponseMinutes(userId) {
  const rows = await ServiceRequest.aggregate([
    { $match: { worker: userId, respondedAt: { $ne: null } } },
    { $project: { delta: { $subtract: ['$respondedAt', '$createdAt'] } } },
    { $group: { _id: null, avgMs: { $avg: '$delta' } } },
  ]);
  return rows.length ? Math.max(0, Math.round(rows[0].avgMs / 60000)) : 0;
}

/** Distinct customers who hired the same worker more than once. */
async function repeatCustomerCount(userId) {
  const rows = await ServiceRequest.aggregate([
    { $match: { worker: userId, status: REQUEST_STATUS.COMPLETED } },
    { $group: { _id: '$customer', jobs: { $sum: 1 } } },
    { $match: { jobs: { $gt: 1 } } },
    { $count: 'repeat' },
  ]);
  return rows[0]?.repeat || 0;
}

/**
 * Composite 0–100 trust score. Used only for tie-breaking and profile badges —
 * never as a substitute for relevance in search ranking.
 */
function trustScore({ avgRating, reviewCount, completedJobs, completionRate, responseRate, isVerified }) {
  const ratingPart = (Math.max(0, avgRating - 2.5) / 2.5) * 35; // 0–35
  const volumePart = Math.min(1, completedJobs / 20) * 20; // 0–20
  const confidence = Math.min(1, reviewCount / 10) * 10; // 0–10
  const reliability = ((completionRate / 100) * 15 + (responseRate / 100) * 10); // 0–25
  const verified = isVerified ? 10 : 0; // 0–10
  return Math.round(Math.min(100, ratingPart + volumePart + confidence + reliability + verified));
}

/**
 * Recompute and persist every reputation figure for one user.
 * @param {string|import('mongoose').Types.ObjectId} userId
 */
async function recompute(userId) {
  try {
    const profile = await StudentProfile.findOne({ user: userId }).populate('user', 'isVerified');
    if (!profile) return null;
    const oid = profile.user._id ?? profile.user;

    const [reviews, requests, avgResponseMinutes, repeatCustomers] = await Promise.all([
      aggregateReviews(oid),
      aggregateRequests(oid),
      averageResponseMinutes(oid),
      repeatCustomerCount(oid),
    ]);

    const workerAvg = round1(reviews.worker?.avg || 0);
    profile.stats = {
      ...profile.stats,
      avgRating: workerAvg,
      reviewCount: reviews.worker?.count || 0,
      completedJobs: requests.completed,
      cancelledJobs: requests.cancelled,
      totalRequests: requests.total,
      acceptedRequests: requests.accepted,
      completionRate: requests.completionRate,
      responseRate: requests.responseRate,
      avgResponseMinutes,
      repeatCustomers,
    };
    await profile.save();

    const score = trustScore({
      avgRating: workerAvg,
      reviewCount: reviews.worker?.count || 0,
      completedJobs: requests.completed,
      completionRate: requests.completionRate,
      responseRate: requests.responseRate,
      isVerified: Boolean(profile.user?.isVerified),
    });

    await Rating.findOneAndUpdate(
      { user: oid },
      {
        $set: {
          asWorker: {
            avgRating: workerAvg,
            reviewCount: reviews.worker?.count || 0,
            distribution: {
              1: reviews.worker?.r1 || 0,
              2: reviews.worker?.r2 || 0,
              3: reviews.worker?.r3 || 0,
              4: reviews.worker?.r4 || 0,
              5: reviews.worker?.r5 || 0,
            },
            aspects: {
              quality: round1(reviews.worker?.quality || 0),
              communication: round1(reviews.worker?.communication || 0),
              punctuality: round1(reviews.worker?.punctuality || 0),
              value: round1(reviews.worker?.value || 0),
            },
          },
          asCustomer: {
            avgRating: round1(reviews.customer?.avg || 0),
            reviewCount: reviews.customer?.count || 0,
          },
          trustScore: score,
          computedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    return { stats: profile.stats, trustScore: score };
  } catch (err) {
    logger.warn(`reputation recompute failed for ${userId}: ${err.message}`);
    return null;
  }
}

/** Refresh the per-service rating rollup after a review lands. */
async function recomputeService(serviceId) {
  if (!serviceId) return null;
  const rows = await Review.aggregate([
    { $match: { service: serviceId, isVisible: true } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  const completed = await ServiceRequest.countDocuments({
    service: serviceId,
    status: REQUEST_STATUS.COMPLETED,
  });
  return Service.updateOne(
    { _id: serviceId },
    {
      $set: {
        'stats.avgRating': round1(rows[0]?.avg || 0),
        'stats.reviewCount': rows[0]?.count || 0,
        'stats.completed': completed,
      },
    }
  );
}

/** Messages sent, used by the admin dashboard's activity panel. */
function messageVolume(since) {
  return Message.countDocuments({ createdAt: { $gte: since } });
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

module.exports = { recompute, recomputeService, trustScore, messageVolume, aggregateRequests };
