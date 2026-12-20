'use strict';

const adminService = require('../services/adminService');
const reportService = require('../services/reportService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, paginated } = require('../utils/apiResponse');

/**
 * Admin dashboard (spec §27).
 *
 * Everything below `/api/admin` sits behind `authenticate` + `requireAdmin`.
 * The numbers are aggregated per request rather than cached, because an admin
 * looking at a moderation queue needs the current state, not a two-minute-old
 * approximation.
 */

/** Overview cards, charts and leaderboards for the window in `?days=`. */
const stats = asyncHandler(async (req, res) => ok(res, await adminService.stats({ days: req.query.days })));

/**
 * What students search for, and which searches came back empty. The
 * zero-result list is the most actionable thing here: it names the skills the
 * marketplace does not yet cover.
 */
const searchInsights = asyncHandler(async (req, res) =>
  ok(res, await adminService.searchInsights({ days: req.query.days }))
);

/** Queue badge — open plus under-review reports. */
const moderationSummary = asyncHandler(async (_req, res) => ok(res, await reportService.counts()));

/* ----------------------------- user management ----------------------------- */

const listUsers = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await adminService.listUsers(req.query);
  return paginated(res, items, { page, limit, total });
});

const getUser = asyncHandler(async (req, res) => ok(res, await adminService.getUser(req.params.id)));

/**
 * Warn, suspend, ban or reinstate. A suspension revokes the account's refresh
 * tokens, so it takes effect immediately rather than whenever the current access
 * token happens to expire.
 */
const updateUserStatus = asyncHandler(async (req, res) =>
  ok(res, await adminService.setUserStatus(req.userId, req.params.id, req.body), {
    message: `Account set to ${req.body.accountStatus.toLowerCase()}`,
  })
);

/** Manual student verification — the `MANUAL_ADMIN` path from spec §11. */
const setUserVerified = asyncHandler(async (req, res) =>
  ok(res, await adminService.setUserVerified(req.userId, req.params.id, req.body), {
    message: req.body.isVerified ? 'Student verified' : 'Verification removed',
  })
);

/* --------------------------- content moderation --------------------------- */

const moderateService = asyncHandler(async (req, res) =>
  ok(res, await adminService.moderateService(req.userId, req.params.id, req.body), {
    message: 'Listing updated',
  })
);

/** Reviews are hidden, never deleted — they belong to a real transaction. */
const setReviewVisibility = asyncHandler(async (req, res) =>
  ok(res, await adminService.setReviewVisibility(req.userId, req.params.id, req.body), {
    message: req.body.isVisible ? 'Review restored' : 'Review hidden',
  })
);

/* ------------------------------- maintenance ------------------------------- */

/** Embedding coverage: how much of the corpus semantic search can actually see. */
const embeddingStatus = asyncHandler(async (_req, res) => ok(res, await adminService.embeddingStatus()));

/** Re-embed profiles and listings. Idempotent; skips text that has not changed. */
const syncEmbeddings = asyncHandler(async (req, res) =>
  ok(res, await adminService.syncEmbeddings(req.body), { message: 'Embedding sync complete' })
);

/**
 * Rebuild every denormalised counter from source and drop the caches. Safe to
 * run at any time — which is the point of keeping reputation derived.
 */
const refreshDerivedData = asyncHandler(async (_req, res) =>
  ok(res, await adminService.refreshDerivedData(), { message: 'Derived data rebuilt' })
);

module.exports = {
  stats,
  searchInsights,
  moderationSummary,
  listUsers,
  getUser,
  updateUserStatus,
  setUserVerified,
  moderateService,
  setReviewVisibility,
  embeddingStatus,
  syncEmbeddings,
  refreshDerivedData,
};
