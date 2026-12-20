'use strict';

const collegeService = require('../services/collegeService');
const taxonomyService = require('../services/taxonomyService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');

/**
 * Colleges, categories and skills — the vocabulary every other feature shares.
 *
 * These reads are the most cacheable in the API and are hit on every page load
 * (register form, filter panels, the search bar's suggestion list), which is why
 * the underlying services memoise counts rather than re-aggregating per call.
 */

/* -------------------------------- colleges -------------------------------- */

const listColleges = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await collegeService.list(req.query);
  return paginated(res, items, { page, limit, total });
});

const getCollege = asyncHandler(async (req, res) => ok(res, await collegeService.getById(req.params.id)));

const getCollegeBySlug = asyncHandler(async (req, res) =>
  ok(res, await collegeService.getBySlug(req.params.slug))
);

/** Marketplace activity for one campus — powers the college landing page. */
const getCollegeStats = asyncHandler(async (req, res) =>
  ok(res, await collegeService.getStats(req.params.id))
);

const createCollege = asyncHandler(async (req, res) =>
  created(res, await collegeService.create(req.body), 'College added')
);

const updateCollege = asyncHandler(async (req, res) =>
  ok(res, await collegeService.update(req.params.id, req.body), { message: 'College updated' })
);

/* ------------------------------- categories ------------------------------- */

const listCategories = asyncHandler(async (req, res) =>
  ok(
    res,
    await taxonomyService.listCategories({
      includeInactive: req.query.includeInactive === 'true',
      withCounts: req.query.withCounts !== 'false',
    })
  )
);

const getCategoryBySlug = asyncHandler(async (req, res) =>
  ok(res, await taxonomyService.getCategoryBySlug(req.params.slug))
);

const createCategory = asyncHandler(async (req, res) =>
  created(res, await taxonomyService.createCategory(req.body), 'Category added')
);

const updateCategory = asyncHandler(async (req, res) =>
  ok(res, await taxonomyService.updateCategory(req.params.id, req.body), { message: 'Category updated' })
);

/* --------------------------------- skills --------------------------------- */

/**
 * Skill lookup — typeahead for profile editing and the search filter panel.
 * `popular=true` sorts by real `usageCount`, so the suggestions reflect what
 * students on the platform actually offer.
 */
const listSkills = asyncHandler(async (req, res) =>
  ok(
    res,
    await taxonomyService.listSkills({
      q: req.query.q,
      categoryId: req.query.categoryId,
      limit: req.query.limit,
      popular: req.query.popular === 'true',
    })
  )
);

module.exports = {
  listColleges,
  getCollege,
  getCollegeBySlug,
  getCollegeStats,
  createCollege,
  updateCollege,
  listCategories,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  listSkills,
};
