'use strict';

const { z, objectId, slug, text, optionalText, url, pageQuery, idParam } = require('./common');

/**
 * Colleges, categories and skills — the shared taxonomy (spec §12, §22).
 *
 * Reads are public: the search bar, filters and the register form all need this
 * vocabulary before anyone signs in. Writes are admin-only, enforced at the
 * route layer, because the taxonomy is what search relevance is built on — a
 * student inventing a category would quietly fragment matching for everyone.
 *
 * The one exception is `Skill`: `taxonomyService.ensureSkills` creates skills
 * on demand as students tag their profiles, since that vocabulary genuinely
 * belongs to them. Those are created through service code, never this endpoint.
 */

const emailDomain = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Enter a bare domain like university.edu.in');

const listColleges = pageQuery(50, 200).extend({
  q: optionalText(120),
  city: optionalText(80),
  status: z.enum(['ACTIVE', 'PENDING', 'INACTIVE']).optional(),
});

const createCollege = z.object({
  name: text(3, 160),
  shortName: optionalText(40),
  city: text(2, 80),
  state: optionalText(80),
  country: optionalText(80),
  /** Domains that make a college e-mail self-verifying. */
  emailDomains: z.array(emailDomain).max(10).default([]),
  verificationEnabled: z.boolean().optional(),
  logoUrl: url.optional(),
  website: url.optional(),
  status: z.enum(['ACTIVE', 'PENDING', 'INACTIVE']).optional(),
});

const updateCollege = createCollege.partial();

const listCategories = z.object({
  includeInactive: z.enum(['true', 'false']).optional(),
  withCounts: z.enum(['true', 'false']).optional(),
});

const createCategory = z.object({
  name: text(2, 80),
  description: optionalText(400),
  icon: optionalText(40),
  colorToken: optionalText(40),
  parent: objectId.nullable().optional(),
  order: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
  /**
   * Free-text terms that should map to this category. These feed the
   * DB-grounded synonym expansion in query understanding, so they are worth
   * filling in generously.
   */
  keywords: z.array(text(1, 40)).max(30).default([]),
});

const updateCategory = createCategory.partial();

const listSkills = z.object({
  q: optionalText(80),
  categoryId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(300).default(100),
  popular: z.enum(['true', 'false']).optional(),
});

module.exports = {
  listColleges: { query: listColleges },
  getCollege: { params: idParam },
  getCollegeBySlug: { params: z.object({ slug }) },
  createCollege: { body: createCollege },
  updateCollege: { params: idParam, body: updateCollege },

  listCategories: { query: listCategories },
  getCategoryBySlug: { params: z.object({ slug }) },
  createCategory: { body: createCategory },
  updateCategory: { params: idParam, body: updateCategory },

  listSkills: { query: listSkills },
};
