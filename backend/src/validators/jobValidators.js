'use strict';

const {
  z,
  objectId,
  idOrSlug,
  slug,
  text,
  optionalText,
  money,
  location,
  visibilityEnum,
  urgencyEnum,
  slotEnum,
  pageQuery,
  sortQuery,
  csvArray,
  idParam,
  futureDate,
} = require('./common');
const { JOB_STATUS, APPLICATION_STATUS } = require('../config/constants');

/**
 * Job marketplace payloads (spec §15) — the mirror image of services: here the
 * customer publishes and workers respond.
 *
 * A budget is a range, and `isNegotiable` is a first-class flag rather than a
 * magic zero, because ranking scores budget fit and needs to tell "flexible"
 * apart from "free".
 */

const budget = z
  .object({
    min: money.optional(),
    max: money.optional(),
    currency: z.string().trim().length(3).toUpperCase().optional(),
    isNegotiable: z.boolean().optional(),
  })
  .refine((v) => v.min === undefined || v.max === undefined || v.max >= v.min, {
    message: 'Maximum budget must be at least the minimum',
    path: ['max'],
  });

const attachment = z.object({
  url: z.string().trim().max(500).min(1),
  name: optionalText(200),
  mimeType: optionalText(120),
  size: z.number().int().min(0).max(50 * 1024 * 1024).optional(),
});

const createJob = z
  .object({
    title: text(6, 140),
    description: text(30, 5000),
    categoryId: idOrSlug.optional(),
    category: idOrSlug.optional(),
    requiredSkills: z.array(text(1, 60)).max(15).default([]),
    skills: z.array(text(1, 60)).max(15).optional(),
    budget: budget.optional(),
    deadline: futureDate.optional(),
    preferredDate: futureDate.optional(),
    preferredTime: slotEnum.optional(),
    durationHours: z.number().min(0).max(500).optional(),
    urgency: urgencyEnum.optional(),
    location: location.optional(),
    collegeVisibility: visibilityEnum.optional(),
    attachments: z.array(attachment).max(5).default([]),
  })
  .refine((v) => Boolean(v.categoryId || v.category), {
    message: 'Choose a category',
    path: ['categoryId'],
  })
  .refine((v) => (v.requiredSkills?.length || 0) + (v.skills?.length || 0) > 0, {
    message: 'List at least one skill you need',
    path: ['requiredSkills'],
  });

const updateJob = z
  .object({
    title: text(6, 140).optional(),
    description: text(30, 5000).optional(),
    categoryId: idOrSlug.optional(),
    category: idOrSlug.optional(),
    requiredSkills: z.array(text(1, 60)).max(15).optional(),
    budget: budget.optional(),
    deadline: futureDate.optional(),
    preferredDate: futureDate.optional(),
    preferredTime: slotEnum.optional(),
    durationHours: z.number().min(0).max(500).optional(),
    urgency: urgencyEnum.optional(),
    location: location.optional(),
    collegeVisibility: visibilityEnum.optional(),
    attachments: z.array(attachment).max(5).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const listJobs = pageQuery(12, 48).extend({
  q: optionalText(120),
  category: slug.optional(),
  skills: csvArray(10).optional(),
  college: objectId.optional(),
  urgency: urgencyEnum.optional(),
  mode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']).optional(),
  city: optionalText(80),
  minBudget: z.coerce.number().min(0).max(1_000_000).optional(),
  maxBudget: z.coerce.number().min(0).max(1_000_000).optional(),
  deadlineBefore: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  /** Honoured for admins only; `jobService.list` pins everyone else to OPEN. */
  status: z.enum(Object.values(JOB_STATUS)).optional(),
  sort: sortQuery,
});

const listMyJobs = pageQuery(20, 50).extend({
  status: z.enum(Object.values(JOB_STATUS)).optional(),
});

const closeJob = z.object({
  status: z.enum([JOB_STATUS.CLOSED, JOB_STATUS.CANCELLED]).optional(),
  reason: optionalText(300),
});

/* ------------------------------- applications ------------------------------ */

const applyToJob = z.object({
  coverLetter: text(20, 2000),
  /** What the applicant is asking for; the job's budget is only a guide. */
  proposedPrice: money.optional(),
  availabilityNote: optionalText(200),
  estimatedDays: z.number().min(0).max(365).optional(),
  attachments: z.array(attachment).max(3).default([]),
});

const listApplications = pageQuery(20, 50).extend({
  status: z.enum(Object.values(APPLICATION_STATUS)).optional(),
  sort: sortQuery,
});

const applicationDecision = z.object({
  note: optionalText(500),
});

module.exports = {
  createJob: { body: createJob },
  updateJob: { params: idParam, body: updateJob },
  getJob: { params: idParam },
  listJobs: { query: listJobs },
  listMyJobs: { query: listMyJobs },
  closeJob: { params: idParam, body: closeJob },
  reopenJob: { params: idParam },

  applyToJob: { params: idParam, body: applyToJob },
  listJobApplications: { params: idParam, query: listApplications },
  listMyApplications: { query: listApplications },
  applicationDecision: { params: idParam, body: applicationDecision },
  applicationId: { params: idParam },
};
