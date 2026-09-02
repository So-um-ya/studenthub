'use strict';

const { Report, User, Service, JobPost, Review, Message } = require('../models');
const adminService = require('./adminService');
const notificationService = require('./notificationService');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const { getPagination } = require('../utils/pagination');
const { userRef } = require('../utils/serializers');
const {
  REPORT_TARGETS,
  REPORT_STATUS,
  MODERATION_ACTIONS,
  SERVICE_STATUS,
  JOB_STATUS,
  NOTIFICATION_TYPES,
} = require('../config/constants');

/**
 * Reporting and moderation queue (spec §26).
 *
 * A report is a claim about a specific thing, so the target is resolved at
 * creation time: the id has to exist, and its owner is denormalised onto the
 * report. That makes the queue answerable without five conditional lookups per
 * row, and means a report survives the content later being hidden — which is
 * exactly when a moderator most needs to read it.
 *
 * Resolution is one operation. Review, Warn, Suspend, Ban and Dismiss all write
 * the same audit trail on the same document, and the account-facing half is
 * delegated to `adminService.applyModeration`, so a suspension raised from a
 * report behaves identically to one raised from the user table.
 */

/** How to find each reportable thing, and who is answerable for it. */
const TARGETS = {
  [REPORT_TARGETS.USER]: {
    model: User,
    select: 'name email accountStatus isVerified',
    owner: (doc) => doc._id,
    summary: (doc) => ({ label: doc.name, detail: doc.email }),
  },
  [REPORT_TARGETS.SERVICE]: {
    model: Service,
    select: 'title description owner status categorySlug',
    owner: (doc) => doc.owner,
    summary: (doc) => ({ label: doc.title, detail: doc.description?.slice(0, 200) }),
  },
  [REPORT_TARGETS.JOB]: {
    model: JobPost,
    select: 'title description owner status categorySlug',
    owner: (doc) => doc.owner,
    summary: (doc) => ({ label: doc.title, detail: doc.description?.slice(0, 200) }),
  },
  [REPORT_TARGETS.REVIEW]: {
    model: Review,
    select: 'comment rating reviewer reviewee isVisible',
    owner: (doc) => doc.reviewer,
    summary: (doc) => ({ label: `${doc.rating}★ review`, detail: doc.comment }),
  },
  [REPORT_TARGETS.MESSAGE]: {
    model: Message,
    select: 'body sender recipient conversation',
    owner: (doc) => doc.sender,
    summary: (doc) => ({ label: 'Message', detail: doc.body?.slice(0, 200) }),
  },
};

function reportCard(report) {
  return {
    id: String(report._id),
    reporter: report.reporter?.name ? userRef(report.reporter) : { id: String(report.reporter) },
    targetType: report.targetType,
    targetId: String(report.targetId),
    targetOwner: report.targetOwner?.name ? userRef(report.targetOwner) : null,
    reason: report.reason,
    description: report.description,
    evidenceUrls: report.evidenceUrls || [],
    status: report.status,
    action: report.action,
    resolutionSummary: report.resolutionSummary || null,
    handledAt: report.handledAt || null,
    noteCount: report.adminNotes?.length || 0,
    createdAt: report.createdAt,
  };
}

/**
 * File a report. Repeat reports of the same target by the same student update
 * the existing row rather than erroring — the unique index guarantees one claim
 * per reporter per target, so the queue never fills with duplicates.
 */
async function create(userId, payload = {}) {
  const spec = TARGETS[payload.targetType];
  if (!spec) throw ApiError.badRequest('That is not something you can report');

  const target = await spec.model.findById(payload.targetId).select(spec.select).lean();
  if (!target) throw ApiError.notFound('The content you reported no longer exists');

  const ownerId = spec.owner(target);
  if (ownerId && String(ownerId) === String(userId)) {
    throw ApiError.badRequest('You cannot report your own content');
  }

  const existing = await Report.findOne({
    reporter: userId,
    targetType: payload.targetType,
    targetId: payload.targetId,
  });

  if (existing) {
    existing.reason = payload.reason;
    existing.description = payload.description;
    existing.evidenceUrls = payload.evidenceUrls || [];
    // A resolved report that is filed again is a fresh complaint.
    if (existing.status !== REPORT_STATUS.OPEN) {
      existing.status = REPORT_STATUS.OPEN;
      existing.handledBy = null;
      existing.handledAt = null;
    }
    await existing.save();
    return reportCard(existing);
  }

  const report = await Report.create({
    reporter: userId,
    targetType: payload.targetType,
    targetId: payload.targetId,
    targetOwner: ownerId || null,
    reason: payload.reason,
    description: payload.description,
    evidenceUrls: payload.evidenceUrls || [],
    status: REPORT_STATUS.OPEN,
  });

  // Keep the flag counters on the content itself so the owner's dashboard and
  // the admin queue agree about how much attention something is getting.
  await bumpContentFlags(payload.targetType, payload.targetId);

  logger.info(`[report] ${payload.targetType} ${payload.targetId} reported for ${payload.reason}`);
  return reportCard(report);
}

/** Increment the reported item's own flag counter where it has one. */
async function bumpContentFlags(targetType, targetId) {
  const update = { $inc: { 'moderation.reportCount': 1 }, $set: { 'moderation.isFlagged': true } };
  if (targetType === REPORT_TARGETS.SERVICE) await Service.updateOne({ _id: targetId }, update);
  if (targetType === REPORT_TARGETS.REVIEW) await Review.updateOne({ _id: targetId }, update);
  if (targetType === REPORT_TARGETS.JOB) await JobPost.updateOne({ _id: targetId }, update).catch(() => {});
}

/** A student's own reports — so filing one is not a black hole. */
async function listMine(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { reporter: userId };
  const [rows, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Report.countDocuments(filter),
  ]);
  return { items: rows.map(reportCard), total, page, limit };
}

/** The moderation queue. Open reports first, oldest first inside each status. */
async function list(query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.targetType) filter.targetType = query.targetType;
  if (query.reason) filter.reason = query.reason;

  const [rows, total] = await Promise.all([
    Report.find(filter)
      .sort({ status: 1, createdAt: 1 })
      .skip(skip)
      .limit(limit)
      .populate('reporter', 'name avatarUrl isVerified')
      .populate('targetOwner', 'name avatarUrl isVerified accountStatus')
      .lean({ virtuals: true }),
    Report.countDocuments(filter),
  ]);

  return { items: rows.map(reportCard), total, page, limit };
}

/**
 * One report with the reported content attached, plus how many other reports
 * exist against the same target and the same owner. A moderator deciding between
 * a warning and a ban needs the pattern, not just the single complaint.
 */
async function getById(reportId) {
  const report = await Report.findById(reportId)
    .populate('reporter', 'name email avatarUrl isVerified')
    .populate('targetOwner', 'name email avatarUrl isVerified accountStatus moderation')
    .populate('handledBy', 'name')
    .populate('adminNotes.admin', 'name')
    .lean({ virtuals: true });
  if (!report) throw ApiError.notFound('Report not found');

  const spec = TARGETS[report.targetType];
  const target = spec ? await spec.model.findById(report.targetId).select(spec.select).lean() : null;

  const [sameTarget, sameOwner] = await Promise.all([
    Report.countDocuments({ targetType: report.targetType, targetId: report.targetId }),
    report.targetOwner ? Report.countDocuments({ targetOwner: report.targetOwner._id }) : 0,
  ]);

  return {
    ...reportCard(report),
    reporter: report.reporter ? userRef(report.reporter) : null,
    handledBy: report.handledBy?.name || null,
    adminNotes: (report.adminNotes || []).map((entry) => ({
      admin: entry.admin?.name || 'Moderator',
      note: entry.note,
      at: entry.at,
    })),
    /** Snapshot of what was reported — present even if it is now hidden. */
    target: target ? { id: String(target._id), exists: true, ...spec.summary(target) } : { exists: false },
    context: { reportsAgainstTarget: sameTarget, reportsAgainstOwner: sameOwner },
  };
}

/** Statuses implied by each action, unless the moderator overrides them. */
const STATUS_FOR_ACTION = {
  [MODERATION_ACTIONS.NONE]: REPORT_STATUS.UNDER_REVIEW,
  [MODERATION_ACTIONS.DISMISS]: REPORT_STATUS.DISMISSED,
  [MODERATION_ACTIONS.WARN]: REPORT_STATUS.RESOLVED,
  [MODERATION_ACTIONS.SUSPEND]: REPORT_STATUS.RESOLVED,
  [MODERATION_ACTIONS.BAN]: REPORT_STATUS.RESOLVED,
  [MODERATION_ACTIONS.CONTENT_REMOVED]: REPORT_STATUS.RESOLVED,
};

/**
 * Resolve a report: record the decision, act on the account if the action calls
 * for it, optionally hide the content, and tell both students something
 * happened. The reporter hears the outcome without being told what was done to
 * the other account — enough to know they were listened to, not enough to turn
 * the queue into a way of probing other people's moderation history.
 */
async function resolve(adminId, reportId, payload = {}) {
  const report = await Report.findById(reportId);
  if (!report) throw ApiError.notFound('Report not found');

  const { action, note, suspendDays, resolutionSummary, removeContent } = payload;

  report.action = action;
  report.status = payload.status || STATUS_FOR_ACTION[action] || REPORT_STATUS.RESOLVED;
  report.adminNotes.push({ admin: adminId, note, at: new Date() });
  report.handledBy = adminId;
  report.handledAt = new Date();
  if (resolutionSummary) report.resolutionSummary = resolutionSummary;
  await report.save();

  let moderation = null;
  if (report.targetOwner) {
    moderation = await adminService.applyModeration(adminId, report.targetOwner, {
      action,
      suspendDays,
      reason: resolutionSummary || note,
    });
  }

  let contentAction = null;
  if (removeContent || action === MODERATION_ACTIONS.CONTENT_REMOVED) {
    contentAction = await hideContent(adminId, report, note);
  }

  await notificationService.notify(report.reporter, NOTIFICATION_TYPES.REPORT_UPDATE, {
    body:
      report.status === REPORT_STATUS.DISMISSED
        ? 'We reviewed your report and did not find a policy breach. Thanks for flagging it.'
        : 'We reviewed your report and took action. Thanks for helping keep StudentHub safe.',
    actorId: adminId,
  });

  return { report: reportCard(report), moderation, content: contentAction };
}

/**
 * Hide the reported content itself. Nothing is deleted: reviews and listings are
 * attached to real completed transactions, so they are made invisible and the
 * reason is stored alongside.
 */
async function hideContent(adminId, report, note) {
  switch (report.targetType) {
    case REPORT_TARGETS.SERVICE:
      await adminService.moderateService(adminId, report.targetId, {
        status: SERVICE_STATUS.SUSPENDED,
        note: note || 'Suspended following a report',
      });
      return { type: 'SERVICE', hidden: true };

    case REPORT_TARGETS.REVIEW:
      await adminService.setReviewVisibility(adminId, report.targetId, {
        isVisible: false,
        note: note || 'Hidden following a report',
      });
      return { type: 'REVIEW', hidden: true };

    case REPORT_TARGETS.JOB: {
      const job = await JobPost.findById(report.targetId);
      if (job) {
        job.status = JOB_STATUS.CLOSED;
        job.moderation.isFlagged = true;
        job.moderation.note = note || 'Closed following a report';
        await job.save();
        await notificationService.notify(job.owner, NOTIFICATION_TYPES.ADMIN_ACTION, {
          title: 'Job post closed',
          body: `"${job.title}" was closed by a moderator. Reason: ${note || 'policy breach'}`,
          actorId: adminId,
        });
      }
      return { type: 'JOB', hidden: Boolean(job) };
    }

    case REPORT_TARGETS.MESSAGE: {
      // A single message is redacted rather than removed, so the thread still
      // reads coherently for both parties and for any later dispute.
      const result = await Message.updateOne(
        { _id: report.targetId },
        { $set: { body: '[removed by a moderator]', attachments: [], editedAt: new Date() } }
      );
      return { type: 'MESSAGE', hidden: result.modifiedCount > 0 };
    }

    default:
      return null;
  }
}

/** Queue counters for the admin nav badge. */
async function counts() {
  const [open, underReview, resolved, dismissed] = await Promise.all([
    Report.countDocuments({ status: REPORT_STATUS.OPEN }),
    Report.countDocuments({ status: REPORT_STATUS.UNDER_REVIEW }),
    Report.countDocuments({ status: REPORT_STATUS.RESOLVED }),
    Report.countDocuments({ status: REPORT_STATUS.DISMISSED }),
  ]);
  return { open, underReview, resolved, dismissed, pending: open + underReview };
}

module.exports = { create, listMine, list, getById, resolve, counts, reportCard };
