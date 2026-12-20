'use strict';

const profileService = require('../services/profileService');
const reputationService = require('../services/reputationService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, paginated } = require('../utils/apiResponse');
const { toAttachment } = require('../middleware/upload');
const recommendationService = require('../services/recommendationService');

/**
 * Profiles, the worker directory and account settings (spec §11).
 *
 * `GET /profiles/:id` is deliberately open to signed-out visitors — a public
 * profile is how the marketplace is discoverable — but `optionalAuth` means a
 * signed-in viewer also gets their view recorded, which is what feeds
 * "recently viewed" and the interest graph behind recommendations.
 */

const getMyProfile = asyncHandler(async (req, res) =>
  ok(res, await profileService.getProfile(req.userId, { viewerId: req.userId }))
);

const getProfile = asyncHandler(async (req, res) => {
  const profile = await profileService.getProfile(req.params.id, { viewerId: req.userId });
  // Viewing changes what we recommend, so the cached dashboard is now stale.
  if (req.userId) recommendationService.invalidate(req.userId);
  return ok(res, profile);
});

const updateProfile = asyncHandler(async (req, res) =>
  ok(res, await profileService.updateProfile(req.userId, req.body), { message: 'Profile updated' })
);

const updatePortfolio = asyncHandler(async (req, res) =>
  ok(res, await profileService.updatePortfolio(req.userId, req.body.items), {
    message: 'Portfolio updated',
  })
);

const listWorkers = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await profileService.listWorkers(req.query);
  return paginated(res, items, { page, limit, total });
});

const listProfileReviews = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await profileService.listReviews(req.params.id, req.query);
  return paginated(res, items, { page, limit, total });
});

const updateAccount = asyncHandler(async (req, res) =>
  ok(res, await profileService.updateAccount(req.userId, req.body), { message: 'Account updated' })
);

/**
 * Avatar upload. Multer has already validated MIME *and* extension and renamed
 * the file, so all that is left is to point the account at the stored path.
 */
const uploadAvatar = asyncHandler(async (req, res) => {
  const avatarUrl = req.file ? toAttachment(req.file).url : '';
  const user = await profileService.updateAccount(req.userId, { avatarUrl });
  return ok(res, user, { message: 'Photo updated' });
});

const toggleSaveWorker = asyncHandler(async (req, res) => {
  const result = await profileService.toggleSaveWorker(req.userId, req.params.id, req.body?.note);
  recommendationService.invalidate(req.userId);
  return ok(res, result, { message: result.saved ? 'Saved' : 'Removed from saved' });
});

const listSavedWorkers = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await profileService.listSavedWorkers(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/**
 * Recompute this student's own reputation from source documents.
 *
 * Exposed because the cached `stats` are a denormalisation: this endpoint proves
 * they are reproducible, and gives support a way to repair one account without a
 * migration. It reads reviews and requests — it cannot inflate anything.
 */
const refreshMyStats = asyncHandler(async (req, res) =>
  ok(res, await reputationService.recompute(req.userId), { message: 'Reputation recalculated' })
);

module.exports = {
  getMyProfile,
  getProfile,
  updateProfile,
  updatePortfolio,
  listWorkers,
  listProfileReviews,
  updateAccount,
  uploadAvatar,
  toggleSaveWorker,
  listSavedWorkers,
  refreshMyStats,
};
