'use strict';

const {
  z,
  objectId,
  text,
  optionalText,
  url,
  money,
  availability,
  location,
  portfolioItem,
  pageQuery,
  sortQuery,
  csvArray,
  dayEnum,
  slotEnum,
  idParam,
} = require('./common');

/**
 * Profiles, worker browsing and account settings (spec §11).
 *
 * Note what is absent: `stats`, `isVerified`, `role`, `accountStatus` and
 * `isDemo` are never accepted from a client. Reputation is computed from
 * immutable reviews and requests by `reputationService`; verification is set by
 * the auth flow; moderation state is set by admins. A student can describe
 * themselves, not rate themselves.
 */

const skillInput = z.union([
  text(1, 60),
  z.object({
    name: text(1, 60),
    level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT']).optional(),
    yearsExperience: z.number().min(0).max(20).optional(),
  }),
]);

const updateProfile = z
  .object({
    headline: optionalText(120),
    bio: optionalText(1500),
    isOpenToWork: z.boolean().optional(),
    languages: z.array(text(1, 40)).max(10).optional(),
    links: z
      .object({
        github: url.optional(),
        linkedin: url.optional(),
        website: url.optional(),
        behance: url.optional(),
      })
      .partial()
      .optional(),
    rateRange: z
      .object({
        min: money,
        max: money,
        currency: z.string().trim().length(3).toUpperCase().optional(),
      })
      .partial({ currency: true })
      .optional(),
    availability: availability.optional(),
    location: location.optional(),
    skills: z.array(skillInput).max(25).optional(),
  })
  .refine((v) => !v.rateRange || v.rateRange.max === undefined || v.rateRange.max >= v.rateRange.min, {
    message: 'Maximum rate must be at least the minimum',
    path: ['rateRange', 'max'],
  });

const updatePortfolio = z.object({
  items: z.array(portfolioItem).max(12),
});

/** The worker directory — the non-AI browse path over the same documents. */
const listWorkers = pageQuery(12, 48).extend({
  q: optionalText(120),
  skills: csvArray(10).optional(),
  college: objectId.optional(),
  city: optionalText(80),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPrice: z.coerce.number().min(0).max(1_000_000).optional(),
  availableDays: csvArray(7).optional(),
  availableSlots: csvArray(4).optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
  sort: sortQuery,
});

const listProfileReviews = pageQuery(10, 50).extend({
  /** Reviews a student received as the worker, or as the customer. */
  direction: z.enum(['CUSTOMER_TO_WORKER', 'WORKER_TO_CUSTOMER']).optional(),
});

const updateAccount = z.object({
  name: text(2, 80).optional(),
  department: optionalText(100),
  year: z.number().int().min(1).max(6).optional(),
  avatarUrl: url.optional(),
  collegeId: objectId.optional(),
  settings: z
    .object({
      theme: z.enum(['light', 'dark', 'system']).optional(),
      notifyOnMessage: z.boolean().optional(),
      notifyOnRequest: z.boolean().optional(),
    })
    .partial()
    .optional(),
});

const saveWorker = z.object({
  note: optionalText(200),
});

module.exports = {
  updateProfile: { body: updateProfile },
  updatePortfolio: { body: updatePortfolio },
  listWorkers: { query: listWorkers },
  listProfileReviews: { params: idParam, query: listProfileReviews },
  getProfile: { params: idParam },
  updateAccount: { body: updateAccount },
  saveWorker: { params: idParam, body: saveWorker },
  listSaved: { query: pageQuery(12, 48) },
  availabilityOnly: {
    body: z.object({ days: z.array(dayEnum).max(7), slots: z.array(slotEnum).max(4) }),
  },
};
