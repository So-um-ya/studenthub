'use strict';

const { z } = require('zod');
const {
  DAYS,
  TIME_SLOTS,
  URGENCY,
  PRICING_TYPES,
  COLLEGE_VISIBILITY,
} = require('../config/constants');

/**
 * Shared Zod primitives.
 *
 * Two rules hold everywhere in this directory:
 *
 *   1. Query strings arrive as text, so query schemas coerce. Bodies arrive as
 *      JSON and are typed strictly — a client sending `"5"` for a number is a
 *      client bug worth surfacing, not something to paper over.
 *   2. Objects strip unknown keys (Zod's default). Combined with `validate`
 *      replacing `req.body` with the parsed result, a controller can never see
 *      a field a validator did not declare — which is what keeps mass-assignment
 *      out of the services.
 */

/** 24-hex Mongo id. Rejecting early turns a 500 CastError into a clean 400. */
const objectId = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Not a valid id');

/** Lowercase url-safe slug, as produced by `taxonomyService.slugify`. */
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase words separated by hyphens');

/** Either an id or a slug — several endpoints accept both for convenience. */
const idOrSlug = z.union([objectId, slug]);

/** Trimmed, length-bounded free text. */
const text = (min, max) => z.string().trim().min(min).max(max);

/** Optional free text where an empty string means "clear this field". */
const optionalText = (max) => z.string().trim().max(max).optional();

/** Currency amount in the smallest sensible unit for the UI (whole rupees). */
const money = z.number().finite().min(0).max(1_000_000);

/** A URL we are willing to store and later render. */
const url = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Must be an http(s) URL');

const dayEnum = z.enum(DAYS);
const slotEnum = z.enum(TIME_SLOTS);
const urgencyEnum = z.enum(URGENCY);
const pricingTypeEnum = z.enum(Object.values(PRICING_TYPES));
const visibilityEnum = z.enum(Object.values(COLLEGE_VISIBILITY));

/** Availability is approximate by design: days and slots, never timestamps. */
const availability = z
  .object({
    days: z.array(dayEnum).max(7).default([]),
    slots: z.array(slotEnum).max(4).default([]),
    note: optionalText(160),
    timezone: optionalText(64),
  })
  .partial();

/**
 * Location, deliberately coarse. There is no street-address field anywhere in
 * this schema — campus, area and city are the finest granularity we collect.
 */
const location = z
  .object({
    campus: optionalText(120),
    area: optionalText(120),
    city: optionalText(80),
    state: optionalText(80),
    country: optionalText(80),
    mode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']).optional(),
  })
  .partial();

const price = z.object({
  amount: money,
  currency: z.string().trim().length(3).toUpperCase().default('INR'),
  type: pricingTypeEnum.default(PRICING_TYPES.FIXED),
  minHours: z.number().min(0).max(200).optional(),
});

const estimatedCompletion = z.object({
  value: z.number().min(0).max(365).default(1),
  unit: z.enum(['HOURS', 'DAYS', 'WEEKS']).default('DAYS'),
});

const portfolioItem = z.object({
  title: text(1, 120),
  description: optionalText(600),
  url: url.optional(),
  imageUrl: url.optional(),
  tags: z.array(text(1, 40)).max(8).default([]),
});

/**
 * Comma-separated or repeated query values → string array.
 * `?skills=react,node` and `?skills=react&skills=node` both work.
 */
const csvArray = (max = 20) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((value) =>
      (Array.isArray(value) ? value : String(value).split(','))
        .map((v) => String(v).trim())
        .filter(Boolean)
        .slice(0, max)
    );

/** Standard page/limit pair. Services clamp again, so this is belt-and-braces. */
const pageQuery = (defaultLimit = 20, maxLimit = 100) =>
  z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
  });

/** `?sort=-createdAt,price.amount` — the allow-list lives in `getSort`. */
const sortQuery = z
  .string()
  .trim()
  .max(120)
  .regex(/^-?[a-zA-Z][\w.]*(,-?[a-zA-Z][\w.]*)*$/, 'Malformed sort expression')
  .optional();

/** `{ id }` route params — by far the most common shape. */
const idParam = z.object({ id: objectId });

/** ISO date string that must land in the future (preferred dates, deadlines). */
const futureDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
  .refine((v) => new Date(v).getTime() > Date.now() - 60_000, 'Pick a date in the future');

module.exports = {
  z,
  objectId,
  slug,
  idOrSlug,
  text,
  optionalText,
  money,
  url,
  dayEnum,
  slotEnum,
  urgencyEnum,
  pricingTypeEnum,
  visibilityEnum,
  availability,
  location,
  price,
  estimatedCompletion,
  portfolioItem,
  csvArray,
  pageQuery,
  sortQuery,
  idParam,
  futureDate,
};
