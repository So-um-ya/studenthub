'use strict';

const { z, objectId, slug, text, optionalText, dayEnum, slotEnum, idParam } = require('./common');

/**
 * Kept in step with `searchService.MAX_QUERY_LENGTH`. Duplicated rather than
 * imported so this layer stays free of service dependencies — validators load
 * before anything touches the database.
 */
const MAX_QUERY_LENGTH = 300;

/**
 * AI search input (spec §8, §21).
 *
 * The filters mirror `applyExplicitFilters` exactly. They are *hard* constraints
 * applied to the MongoDB query, layered over whatever the model inferred from
 * the sentence — so a student who types "cheap logo designer" and then drags the
 * price slider to ₹2000 gets the slider honoured, not the adjective.
 */

const filters = z
  .object({
    college: objectId.optional(),
    category: slug.optional(),
    skills: z.array(text(1, 60)).max(12).optional(),
    minPrice: z.coerce.number().min(0).max(10_000_000).optional(),
    maxPrice: z.coerce.number().min(0).max(10_000_000).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    availableDays: z.array(dayEnum).max(7).optional(),
    availableSlots: z.array(slotEnum).max(4).optional(),
    mode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']).optional(),
    city: optionalText(80),
    collegeScope: z.enum(['SAME_COLLEGE', 'SAME_CITY', 'ANY']).optional(),
    verifiedOnly: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
  })
  .partial()
  .default({});

const aiSearch = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Describe what you need in a few words')
    .max(MAX_QUERY_LENGTH, 'That search is too long — try summarising it'),
  filters,
  limit: z.coerce.number().int().min(1).max(50).optional(),
  /** Set false to skip the "why this student" bullets and save a round trip. */
  explain: z.boolean().optional().default(true),
});

/** Intent extraction on its own — used by the search bar to preview parsing. */
const parseQuery = z.object({
  query: z.string().trim().min(2).max(MAX_QUERY_LENGTH),
});

/**
 * Click tracking. This closes the relevance loop: which result a student
 * actually opened is the only honest signal about whether the ranking worked.
 */
const trackClick = z.object({
  searchId: objectId,
  workerId: objectId,
});

const recommendForJob = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

module.exports = {
  aiSearch: { body: aiSearch },
  parseQuery: { body: parseQuery },
  trackClick: { body: trackClick },
  recommendForJob: { params: idParam, query: recommendForJob },
  recentSearches: { query: z.object({ limit: z.coerce.number().int().min(1).max(20).default(8) }) },
  home: { query: z.object({ limit: z.coerce.number().int().min(1).max(24).default(8) }) },
};
