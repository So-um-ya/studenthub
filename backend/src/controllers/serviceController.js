'use strict';

const listingService = require('../services/serviceListingService');
const reviewService = require('../services/reviewService');
const recommendationService = require('../services/recommendationService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');
const { toAttachment } = require('../middleware/upload');

/**
 * Service marketplace endpoints (spec §13).
 *
 * Every read passes `req.user` through as the *viewer*, not as an identity
 * check: `visibilityFilter` uses it to decide which college-scoped listings are
 * visible. A signed-out visitor sees only listings published to all colleges,
 * which is the honest answer rather than an empty page.
 */

const createService = asyncHandler(async (req, res) =>
  created(res, await listingService.create(req.userId, req.body), 'Service published')
);

const updateService = asyncHandler(async (req, res) =>
  ok(res, await listingService.update(req.userId, req.params.id, req.body), {
    message: 'Service updated',
  })
);

const getService = asyncHandler(async (req, res) => {
  const service = await listingService.getById(req.params.id, { viewerId: req.userId });
  if (req.userId) recommendationService.invalidate(req.userId);
  return ok(res, service);
});

const listServices = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await listingService.list(req.query, { viewer: req.user });
  return paginated(res, items, { page, limit, total });
});

/** The owner's own shelf — includes drafts, paused and archived listings. */
const listMyServices = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await listingService.listMine(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

const setStatus = asyncHandler(async (req, res) =>
  ok(res, await listingService.setStatus(req.userId, req.params.id, req.body.status), {
    message: `Service ${req.body.status.toLowerCase()}`,
  })
);

/**
 * Archive rather than delete. Completed requests and the reviews attached to
 * them must keep pointing at the listing they were about, so nothing is ever
 * removed from under a student's transaction history.
 */
const archiveService = asyncHandler(async (req, res) =>
  ok(res, await listingService.archive(req.userId, req.params.id), { message: 'Service archived' })
);

const similarServices = asyncHandler(async (req, res) =>
  ok(res, await listingService.similar(req.params.id, { limit: req.query.limit }))
);

const listServiceReviews = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await reviewService.listForService(req.params.id, req.query);
  return paginated(res, items, { page, limit, total });
});

/** Upload cover/portfolio images; the client then references the returned urls. */
const uploadServiceImages = asyncHandler(async (req, res) =>
  ok(res, { files: (req.files || []).map(toAttachment) }, { message: 'Images uploaded' })
);

module.exports = {
  createService,
  updateService,
  getService,
  listServices,
  listMyServices,
  setStatus,
  archiveService,
  similarServices,
  listServiceReviews,
  uploadServiceImages,
};
