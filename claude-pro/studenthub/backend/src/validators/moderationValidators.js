'use strict';

const { z, objectId, text, optionalText, url, pageQuery, idParam } = require('./common');
const {
  REPORT_TARGETS,
  REPORT_REASONS,
  REPORT_STATUS,
  MODERATION_ACTIONS,
  ACCOUNT_STATUS,
  SERVICE_STATUS,
} = require('../config/constants');

/**
 * Reporting and admin moderation (spec §26, §27).
 *
 * `ACADEMIC_MISCONDUCT` is a first-class report reason because the academic
 * integrity policy (spec §37) is a real boundary, not boilerplate: tutoring and
 * debugging are welcome, sitting someone's exam is not, and students need a way
 * to flag the difference.
 */

const createReport = z.object({
  targetType: z.enum(Object.values(REPORT_TARGETS)),
  targetId: objectId,
  reason: z.enum(Object.values(REPORT_REASONS)),
  description: text(20, 2000),
  evidenceUrls: z.array(url).max(5).default([]),
});

const listReports = pageQuery(20, 50).extend({
  status: z.enum(Object.values(REPORT_STATUS)).optional(),
  targetType: z.enum(Object.values(REPORT_TARGETS)).optional(),
  reason: z.enum(Object.values(REPORT_REASONS)).optional(),
});

/**
 * One endpoint covers every moderation outcome the spec lists — Review, Warn,
 * Suspend, Ban, Dismiss — because they are all the same decision recorded
 * against the same report, and splitting them would let the audit trail drift.
 */
const resolveReport = z
  .object({
    action: z.enum(Object.values(MODERATION_ACTIONS)),
    status: z.enum(Object.values(REPORT_STATUS)).optional(),
    /** Required for SUSPEND — how long, in days. */
    suspendDays: z.number().int().min(1).max(365).optional(),
    note: text(5, 1000),
    resolutionSummary: optionalText(1000),
    /** Also hide the reported content, not just act on the account. */
    removeContent: z.boolean().optional().default(false),
  })
  .refine((v) => v.action !== MODERATION_ACTIONS.SUSPEND || Boolean(v.suspendDays), {
    message: 'Say how many days the suspension should last',
    path: ['suspendDays'],
  });

/* ---------------------------------- admin ---------------------------------- */

const listUsers = pageQuery(20, 100).extend({
  q: optionalText(120),
  college: objectId.optional(),
  accountStatus: z.enum(Object.values(ACCOUNT_STATUS)).optional(),
  verified: z.enum(['true', 'false']).optional(),
  role: z.enum(['STUDENT', 'ADMIN']).optional(),
  isDemo: z.enum(['true', 'false']).optional(),
  sort: z.string().trim().max(80).optional(),
});

const updateUserStatus = z
  .object({
    accountStatus: z.enum(Object.values(ACCOUNT_STATUS)),
    suspendDays: z.number().int().min(1).max(365).optional(),
    reason: text(5, 500),
  })
  .refine((v) => v.accountStatus !== ACCOUNT_STATUS.SUSPENDED || Boolean(v.suspendDays), {
    message: 'Say how many days the suspension should last',
    path: ['suspendDays'],
  });

const setUserVerified = z.object({
  isVerified: z.boolean(),
  note: optionalText(300),
});

/** Admins can suspend a listing; owners cannot set or clear SUSPENDED. */
const moderateService = z.object({
  status: z.enum([SERVICE_STATUS.SUSPENDED, SERVICE_STATUS.ACTIVE]),
  note: text(5, 300),
});

const statsQuery = z.object({
  /** Window for the dashboard charts. */
  days: z.coerce.number().int().min(1).max(365).default(30),
});

const embeddingSync = z.object({
  force: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(2000).optional(),
});

module.exports = {
  createReport: { body: createReport },
  listMyReports: { query: pageQuery(20, 50) },
  listReports: { query: listReports },
  getReport: { params: idParam },
  resolveReport: { params: idParam, body: resolveReport },

  listUsers: { query: listUsers },
  userId: { params: idParam },
  updateUserStatus: { params: idParam, body: updateUserStatus },
  setUserVerified: { params: idParam, body: setUserVerified },
  moderateService: { params: idParam, body: moderateService },
  setReviewVisibility: { params: idParam, body: z.object({ isVisible: z.boolean(), note: optionalText(300) }) },
  statsQuery: { query: statsQuery },
  embeddingSync: { body: embeddingSync },
};
