'use strict';

const reportService = require('../services/reportService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');

/**
 * Reporting (spec §26).
 *
 * Students file reports; only admins read the queue. The split is enforced by
 * the router (`requireAdmin` on everything below `listMine`), not by a flag
 * checked inside these handlers.
 */

const createReport = asyncHandler(async (req, res) =>
  created(res, await reportService.create(req.userId, req.body), 'Report submitted — thank you')
);

/** A student's own reports, so filing one is not a black hole. */
const listMine = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await reportService.listMine(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/* --------------------------------- admin ---------------------------------- */

const listReports = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await reportService.list(req.query);
  return paginated(res, items, { page, limit, total });
});

const getReport = asyncHandler(async (req, res) => ok(res, await reportService.getById(req.params.id)));

/**
 * One endpoint for every outcome the spec lists — Review, Warn, Suspend, Ban,
 * Dismiss — because they are the same decision recorded against the same report.
 */
const resolveReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.resolve(req.userId, req.params.id, req.body), {
    message: 'Report resolved',
  })
);

const reportCounts = asyncHandler(async (_req, res) => ok(res, await reportService.counts()));

module.exports = { createReport, listMine, listReports, getReport, resolveReport, reportCounts };
