'use strict';

const {
  z,
  objectId,
  idOrSlug,
  slug,
  text,
  optionalText,
  url,
  price,
  estimatedCompletion,
  availability,
  location,
  portfolioItem,
  visibilityEnum,
  pricingTypeEnum,
  pageQuery,
  sortQuery,
  csvArray,
  idParam,
} = require('./common');
const { SERVICE_STATUS } = require('../config/constants');

/**
 * Service marketplace payloads (spec §13).
 *
 * `stats` and `moderation` are not accepted from clients — views, request
 * counts and ratings are only ever written by the code that observes the actual
 * event. A seller cannot type their own "127 orders completed".
 */

const createService = z.object({
  title: text(6, 120),
  description: text(30, 4000),
  /** Accepts a category id or slug; `resolveCategory` handles both. */
  categoryId: idOrSlug.optional(),
  category: idOrSlug.optional(),
  skills: z.array(text(1, 60)).max(15).default([]),
  price,
  estimatedCompletion: estimatedCompletion.optional(),
  availability: availability.optional(),
  location: location.optional(),
  collegeVisibility: visibilityEnum.optional(),
  portfolio: z.array(portfolioItem).max(8).default([]),
  coverImageUrl: url.optional(),
  /** Only DRAFT or ACTIVE at creation; the rest are lifecycle transitions. */
  status: z.enum([SERVICE_STATUS.DRAFT, SERVICE_STATUS.ACTIVE]).optional(),
}).refine((v) => Boolean(v.categoryId || v.category), {
  message: 'Choose a category',
  path: ['categoryId'],
});

/**
 * Update is a partial of create minus the category requirement — omitting the
 * category on a PATCH means "leave it alone", not "clear it".
 */
const updateService = z
  .object({
    title: text(6, 120).optional(),
    description: text(30, 4000).optional(),
    categoryId: idOrSlug.optional(),
    category: idOrSlug.optional(),
    skills: z.array(text(1, 60)).max(15).optional(),
    price: price.partial({ amount: true }).optional(),
    estimatedCompletion: estimatedCompletion.partial().optional(),
    availability: availability.optional(),
    location: location.optional(),
    collegeVisibility: visibilityEnum.optional(),
    portfolio: z.array(portfolioItem).max(8).optional(),
    coverImageUrl: url.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const listServices = pageQuery(12, 48).extend({
  q: optionalText(120),
  category: slug.optional(),
  skills: csvArray(10).optional(),
  college: objectId.optional(),
  owner: objectId.optional(),
  pricingType: pricingTypeEnum.optional(),
  minPrice: z.coerce.number().min(0).max(1_000_000).optional(),
  maxPrice: z.coerce.number().min(0).max(1_000_000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  city: optionalText(80),
  mode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']).optional(),
  sort: sortQuery,
});

const listMyServices = pageQuery(20, 50).extend({
  status: z.enum(Object.values(SERVICE_STATUS)).optional(),
});

/** Owners may pause/resume/archive/draft; SUSPENDED is reserved for admins. */
const setServiceStatus = z.object({
  status: z.enum([
    SERVICE_STATUS.ACTIVE,
    SERVICE_STATUS.PAUSED,
    SERVICE_STATUS.ARCHIVED,
    SERVICE_STATUS.DRAFT,
  ]),
});

module.exports = {
  createService: { body: createService },
  updateService: { params: idParam, body: updateService },
  getService: { params: idParam },
  listServices: { query: listServices },
  listMyServices: { query: listMyServices },
  setServiceStatus: { params: idParam, body: setServiceStatus },
  similarServices: { params: idParam, query: z.object({ limit: z.coerce.number().int().min(1).max(12).default(6) }) },
};
