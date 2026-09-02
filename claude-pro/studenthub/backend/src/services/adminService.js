'use strict';

const {
  User,
  StudentProfile,
  College,
  Service,
  JobPost,
  ServiceRequest,
  Review,
  Payment,
  Report,
  SearchLog,
  Message,
} = require('../models');
const notificationService = require('./notificationService');
const reviewService = require('./reviewService');
const embeddingSyncService = require('./embeddingSyncService');
const collegeService = require('./collegeService');
const taxonomyService = require('./taxonomyService');
const { recommendationCache, searchCache, intentCache } = require('./cache');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const { getPagination, getSort } = require('../utils/pagination');
const {
  ROLES,
  ACCOUNT_STATUS,
  MODERATION_ACTIONS,
  SERVICE_STATUS,
  JOB_STATUS,
  REQUEST_STATUS,
  PAYMENT_STATUS,
  REPORT_STATUS,
  VERIFICATION_METHODS,
  NOTIFICATION_TYPES,
} = require('../config/constants');

/**
 * Admin dashboard and moderation actions (spec §26, §27).
 *
 * Two things this module is careful about:
 *
 *   1. Every number it reports is aggregated from the collections, never stored
 *      as a running total an admin could nudge. The dashboard is a view over the
 *      marketplace, not a scoreboard with its own state.
 *   2. Moderation is recorded, not just applied. A suspension writes the reason
 *      and the expiry onto the account, notifies the student and revokes their
 *      refresh tokens — so "suspended" means signed out now, not signed out at
 *      the next token expiry.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_SORTS = ['createdAt', 'lastActiveAt', 'name', 'email'];

/** Days since an ISO-ish date, for the "new this week" style counters. */
function since(days) {
  return new Date(Date.now() - days * DAY_MS);
}

/* ------------------------------ user directory ----------------------------- */

/**
 * The admin user list. Text search runs against the `name`/`email` text index;
 * everything else is an indexed equality filter, so this stays usable when the
 * platform has grown well past a demo dataset.
 */
async function listUsers(query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};

  if (query.q) filter.$text = { $search: query.q };
  if (query.college) filter.college = query.college;
  if (query.accountStatus) filter.accountStatus = query.accountStatus;
  if (query.role) filter.role = query.role;
  if (query.verified !== undefined) filter.isVerified = query.verified === 'true';
  if (query.isDemo !== undefined) filter.isDemo = query.isDemo === 'true';

  const sort = getSort(query.sort, USER_SORTS, { createdAt: -1 });

  const [rows, total] = await Promise.all([
    User.find(filter)
      .select('name email role college department year isVerified verificationMethod accountStatus moderation isDemo lastActiveAt createdAt avatarUrl')
      .populate('college', 'name slug city')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean({ virtuals: true }),
    User.countDocuments(filter),
  ]);

  return {
    items: rows.map((row) => ({ ...row, id: String(row._id) })),
    total,
    page,
    limit,
  };
}

/**
 * One account with everything a moderator needs to make a decision: their
 * profile, their marketplace activity and the reports filed against them.
 */
async function getUser(userId) {
  const user = await User.findById(userId).populate('college', 'name slug city state').lean({ virtuals: true });
  if (!user) throw ApiError.notFound('Account not found');

  const [profile, services, jobs, asCustomer, asWorker, reviews, reports] = await Promise.all([
    StudentProfile.findOne({ user: userId }).select('-embedding').lean({ virtuals: true }),
    Service.countDocuments({ owner: userId }),
    JobPost.countDocuments({ owner: userId }),
    ServiceRequest.countDocuments({ customer: userId }),
    ServiceRequest.countDocuments({ worker: userId }),
    Review.countDocuments({ reviewee: userId }),
    Report.countDocuments({ targetOwner: userId }),
  ]);

  return {
    user: { ...user, id: String(user._id) },
    profile: profile ? { ...profile, id: String(profile._id) } : null,
    activity: { services, jobs, requestsAsCustomer: asCustomer, requestsAsWorker: asWorker, reviews },
    reportsAgainst: reports,
  };
}

/* ------------------------------- moderation -------------------------------- */

/** Which account status each moderation action implies. */
const STATUS_FOR_ACTION = {
  [MODERATION_ACTIONS.WARN]: ACCOUNT_STATUS.WARNED,
  [MODERATION_ACTIONS.SUSPEND]: ACCOUNT_STATUS.SUSPENDED,
  [MODERATION_ACTIONS.BAN]: ACCOUNT_STATUS.BANNED,
};

/**
 * The single place an account's moderation state changes — used directly by the
 * admin user endpoints and indirectly by report resolution, so both paths write
 * the same fields and send the same notification.
 *
 * Returns `null` for actions that do not touch an account (DISMISS, NONE,
 * CONTENT_REMOVED), which keeps the caller free of special cases.
 */
async function applyModeration(adminId, userId, { action, suspendDays, reason } = {}) {
  const status = STATUS_FOR_ACTION[action];
  if (!status) return null;

  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) throw ApiError.notFound('Account not found');
  if (user.role === ROLES.ADMIN) throw ApiError.forbidden('Administrator accounts cannot be moderated here');

  user.accountStatus = status;
  user.moderation = user.moderation || {};
  user.moderation.lastActionReason = reason;

  if (action === MODERATION_ACTIONS.WARN) {
    user.moderation.warnings = (user.moderation.warnings || 0) + 1;
    user.moderation.suspendedUntil = null;
  }
  if (action === MODERATION_ACTIONS.SUSPEND) {
    user.moderation.suspendedUntil = new Date(Date.now() + (suspendDays || 7) * DAY_MS);
  }
  if (action === MODERATION_ACTIONS.BAN) {
    user.moderation.suspendedUntil = null;
  }

  // A suspension or ban that leaves live sessions running is not a suspension.
  if (action !== MODERATION_ACTIONS.WARN) user.refreshTokens = [];

  await user.save();
  recommendationCache.deletePrefix(`home::${String(user._id)}::`);

  const copy = {
    [MODERATION_ACTIONS.WARN]: {
      title: 'Account warning',
      body: `A moderator reviewed a report about your account: ${reason}`,
    },
    [MODERATION_ACTIONS.SUSPEND]: {
      title: 'Account suspended',
      body: `Your account is suspended until ${user.moderation.suspendedUntil.toDateString()}. Reason: ${reason}`,
    },
    [MODERATION_ACTIONS.BAN]: {
      title: 'Account banned',
      body: `Your account has been banned. Reason: ${reason}`,
    },
  }[action];

  await notificationService.notify(userId, NOTIFICATION_TYPES.ADMIN_ACTION, { ...copy, actorId: adminId });
  logger.warn(`[moderation] ${action} applied to user ${userId} by admin ${adminId}`);

  return { userId: String(user._id), accountStatus: user.accountStatus, moderation: user.moderation };
}

/**
 * Direct status change from the user table — the same mechanics as report
 * resolution, expressed as a target state rather than an action.
 */
async function setUserStatus(adminId, userId, { accountStatus, suspendDays, reason } = {}) {
  if (accountStatus === ACCOUNT_STATUS.ACTIVE) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('Account not found');
    user.accountStatus = ACCOUNT_STATUS.ACTIVE;
    user.moderation = { ...(user.moderation?.toObject?.() || user.moderation || {}), suspendedUntil: null, lastActionReason: reason };
    await user.save();
    await notificationService.notify(userId, NOTIFICATION_TYPES.ADMIN_ACTION, {
      title: 'Account restored',
      body: `Your account is active again. ${reason}`,
      actorId: adminId,
    });
    logger.info(`[moderation] user ${userId} reinstated by admin ${adminId}`);
    return { userId: String(userId), accountStatus: ACCOUNT_STATUS.ACTIVE };
  }

  const action = {
    [ACCOUNT_STATUS.WARNED]: MODERATION_ACTIONS.WARN,
    [ACCOUNT_STATUS.SUSPENDED]: MODERATION_ACTIONS.SUSPEND,
    [ACCOUNT_STATUS.BANNED]: MODERATION_ACTIONS.BAN,
  }[accountStatus];

  return applyModeration(adminId, userId, { action, suspendDays, reason });
}

/**
 * Manual verification (spec §11) — the `MANUAL_ADMIN` path that exists so a
 * student whose college e-mail domain is not on file can still be verified, and
 * so the student-ID method can be layered on later without new plumbing.
 */
async function setUserVerified(adminId, userId, { isVerified, note } = {}) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('Account not found');

  user.isVerified = Boolean(isVerified);
  user.verificationMethod = isVerified ? VERIFICATION_METHODS.MANUAL_ADMIN : VERIFICATION_METHODS.NONE;
  user.verifiedAt = isVerified ? new Date() : null;
  await user.save();

  await notificationService.notify(userId, NOTIFICATION_TYPES.VERIFICATION, {
    verified: user.isVerified,
    body: isVerified
      ? 'A moderator confirmed your student status — your profile now shows the verified badge.'
      : `Your verified status was removed. ${note || ''}`.trim(),
    actorId: adminId,
  });

  searchCache.clear();
  return { userId: String(user._id), isVerified: user.isVerified, verificationMethod: user.verificationMethod };
}

/**
 * Suspend or reinstate a listing. `SUSPENDED` is deliberately not in the set of
 * statuses an owner may set, so this is the only way a listing gets hidden by
 * someone other than its author — and the note explaining why is required.
 */
async function moderateService(adminId, serviceId, { status, note } = {}) {
  const service = await Service.findById(serviceId);
  if (!service) throw ApiError.notFound('Service not found');

  service.status = status;
  service.moderation = service.moderation || {};
  service.moderation.reviewedBy = adminId;
  service.moderation.note = note;
  service.moderation.isFlagged = status === SERVICE_STATUS.SUSPENDED;
  await service.save();

  await notificationService.notify(service.owner, NOTIFICATION_TYPES.ADMIN_ACTION, {
    title: status === SERVICE_STATUS.SUSPENDED ? 'Listing suspended' : 'Listing restored',
    body:
      status === SERVICE_STATUS.SUSPENDED
        ? `"${service.title}" was hidden by a moderator. Reason: ${note}`
        : `"${service.title}" is visible again.`,
    actorId: adminId,
  });

  searchCache.clear();
  recommendationCache.clear();
  return { id: String(service._id), status: service.status };
}

/**
 * Hide or restore a review. Reviews are never deleted by moderators: the rating
 * they carry is part of a completed transaction, so it is hidden and the
 * reputation recomputed from what remains visible.
 */
async function setReviewVisibility(adminId, reviewId, { isVisible, note } = {}) {
  return reviewService.setVisibility(reviewId, isVisible, { adminId, note });
}

/* --------------------------------- charts ---------------------------------- */

/** Documents created per day over the window, zero-filled so charts don't lie. */
async function dailySeries(Model, { days, match = {}, dateField = 'createdAt', sumField = null }) {
  const start = since(days);
  const rows = await Model.aggregate([
    { $match: { ...match, [dateField]: { $gte: start } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: `$${dateField}` } },
        count: { $sum: 1 },
        ...(sumField ? { value: { $sum: `$${sumField}` } } : {}),
      },
    },
  ]);

  const byDay = new Map(rows.map((row) => [row._id, row]));
  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * DAY_MS).toISOString().slice(0, 10);
    const hit = byDay.get(day);
    series.push({ date: day, count: hit?.count || 0, ...(sumField ? { value: hit?.value || 0 } : {}) });
  }
  return series;
}

/**
 * Dashboard payload: totals, the same-window series the charts render, and the
 * leaderboards. Every block is a separate aggregation run in parallel — one slow
 * collection cannot stall the rest, and each number is traceable to a query.
 */
async function stats({ days = 30 } = {}) {
  const start = since(days);

  const [
    users,
    verifiedUsers,
    newUsers,
    colleges,
    services,
    activeServices,
    jobs,
    openJobs,
    requests,
    completedRequests,
    disputedRequests,
    reviews,
    openReports,
    messages,
    searches,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ isVerified: true }),
    User.countDocuments({ createdAt: { $gte: start } }),
    College.countDocuments({}),
    Service.countDocuments({}),
    Service.countDocuments({ status: SERVICE_STATUS.ACTIVE }),
    JobPost.countDocuments({}),
    JobPost.countDocuments({ status: JOB_STATUS.OPEN }),
    ServiceRequest.countDocuments({}),
    ServiceRequest.countDocuments({ status: REQUEST_STATUS.COMPLETED }),
    ServiceRequest.countDocuments({ status: REQUEST_STATUS.DISPUTED }),
    Review.countDocuments({ isVisible: true }),
    Report.countDocuments({ status: { $in: [REPORT_STATUS.OPEN, REPORT_STATUS.UNDER_REVIEW] } }),
    Message.countDocuments({ createdAt: { $gte: start } }),
    SearchLog.countDocuments({ createdAt: { $gte: start } }),
  ]);

  const [released, signupSeries, requestSeries, paymentSeries, searchSeries, topCategories, topColleges] =
    await Promise.all([
      Payment.aggregate([
        { $match: { status: PAYMENT_STATUS.RELEASED } },
        { $group: { _id: null, gross: { $sum: '$amount' }, fees: { $sum: '$platformFee' }, count: { $sum: 1 } } },
      ]),
      dailySeries(User, { days }),
      dailySeries(ServiceRequest, { days }),
      dailySeries(Payment, { days, match: { status: PAYMENT_STATUS.RELEASED }, sumField: 'amount' }),
      dailySeries(SearchLog, { days }),
      ServiceRequest.aggregate([
        { $match: { createdAt: { $gte: start } } },
        // A request carries no category of its own — it inherits one from
        // whichever side started it, so both are joined and coalesced.
        { $lookup: { from: 'services', localField: 'service', foreignField: '_id', as: 'svc' } },
        { $lookup: { from: 'jobposts', localField: 'job', foreignField: '_id', as: 'jb' } },
        {
          $addFields: {
            category: {
              $ifNull: [
                { $arrayElemAt: ['$svc.categorySlug', 0] },
                { $arrayElemAt: ['$jb.categorySlug', 0] },
              ],
            },
          },
        },
        { $match: { category: { $ne: null } } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, category: '$_id', count: 1 } },
      ]),
      User.aggregate([
        { $match: { college: { $ne: null } } },
        { $group: { _id: '$college', students: { $sum: 1 } } },
        { $sort: { students: -1 } },
        { $limit: 8 },
        { $lookup: { from: 'colleges', localField: '_id', foreignField: '_id', as: 'college' } },
        { $unwind: '$college' },
        { $project: { _id: 0, id: '$_id', name: '$college.name', city: '$college.city', students: 1 } },
      ]),
    ]);

  const money = released[0] || { gross: 0, fees: 0, count: 0 };

  return {
    windowDays: days,
    totals: {
      users,
      verifiedUsers,
      newUsers,
      colleges,
      services,
      activeServices,
      jobs,
      openJobs,
      requests,
      completedRequests,
      disputedRequests,
      reviews,
      openReports,
      messages,
      searches,
    },
    /** Simulated money — real arithmetic over the mock provider's ledger. */
    payments: {
      releasedCount: money.count,
      grossValue: Math.round(money.gross || 0),
      platformFees: Math.round(money.fees || 0),
      isSimulated: true,
    },
    completionRate: requests ? Math.round((completedRequests / requests) * 100) : 0,
    charts: {
      signups: signupSeries,
      requests: requestSeries,
      releasedPayments: paymentSeries,
      searches: searchSeries,
    },
    topCategories,
    topColleges,
  };
}

/**
 * What students are actually typing, and how often the pipeline finds nothing.
 * The zero-result list is the most useful thing on the admin dashboard: it names
 * the skills the marketplace is missing.
 */
async function searchInsights({ days = 30 } = {}) {
  const start = since(days);
  const [popular, emptyQueries, modes, timing] = await Promise.all([
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: start } } },
      { $group: { _id: '$rawQuery', hits: { $sum: 1 }, avgResults: { $avg: '$resultCount' } } },
      { $sort: { hits: -1 } },
      { $limit: 15 },
      { $project: { _id: 0, query: '$_id', hits: 1, avgResults: { $round: ['$avgResults', 1] } } },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: start }, resultCount: 0 } },
      { $group: { _id: '$rawQuery', hits: { $sum: 1 } } },
      { $sort: { hits: -1 } },
      { $limit: 15 },
      { $project: { _id: 0, query: '$_id', hits: 1 } },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: start } } },
      { $group: { _id: '$mode', count: { $sum: 1 } } },
      { $project: { _id: 0, mode: '$_id', count: 1 } },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: start } } },
      { $group: { _id: null, avgMs: { $avg: '$tookMs' }, avgResults: { $avg: '$resultCount' } } },
    ]),
  ]);

  return {
    windowDays: days,
    popular,
    zeroResultQueries: emptyQueries,
    modes,
    averages: {
      tookMs: Math.round(timing[0]?.avgMs || 0),
      resultCount: Math.round((timing[0]?.avgResults || 0) * 10) / 10,
    },
  };
}

/* ------------------------------- maintenance ------------------------------- */

/** Re-embed profiles and listings. Safe to run repeatedly; skips unchanged text. */
async function syncEmbeddings({ force = false, limit } = {}) {
  return embeddingSyncService.syncAll({ force, limit });
}

/** Embedding coverage, so an admin can see how much of the corpus is searchable. */
async function embeddingStatus() {
  return embeddingSyncService.stats();
}

/**
 * Rebuild the denormalised counters. Everything here is derived, so this is
 * always safe to run — and being able to prove that is the point.
 */
async function refreshDerivedData() {
  const [colleges, skills] = await Promise.all([
    collegeService.refreshAllStats(),
    taxonomyService.refreshSkillUsage(),
  ]);
  intentCache.clear();
  searchCache.clear();
  recommendationCache.clear();
  return { colleges, skills, cachesCleared: true };
}

module.exports = {
  listUsers,
  getUser,
  applyModeration,
  setUserStatus,
  setUserVerified,
  moderateService,
  setReviewVisibility,
  stats,
  searchInsights,
  syncEmbeddings,
  embeddingStatus,
  refreshDerivedData,
};
