'use strict';

const { JobApplication, JobPost, Service, StudentProfile } = require('../models');
const ApiError = require('../utils/ApiError');
const { applicationCard } = require('../utils/serializers');
const { stripTags, isObjectId } = require('../utils/sanitize');
const { getPagination } = require('../utils/pagination');
const { JOB_STATUS, APPLICATION_STATUS, NOTIFICATION_TYPES } = require('../config/constants');
const notificationService = require('./notificationService');
const requestService = require('./requestService');
const emitter = require('../sockets/emitter');

/**
 * Job applications — the worker's side of the job marketplace.
 *
 * One application per student per job (enforced by a unique index), so a
 * customer's shortlist can never contain the same person twice.
 */

const APPLICANT_POPULATE = [
  { path: 'applicant', select: 'name avatarUrl isVerified college department year isDemo accountStatus' },
  { path: 'service', select: 'title price' },
  { path: 'job', select: 'title budget status owner categorySlug' },
];

/** Apply to an open job. */
async function apply(userId, jobId, payload = {}) {
  const job = await JobPost.findById(jobId).select('owner title status budget requiredSkills');
  if (!job) throw ApiError.notFound('Job not found');
  if (job.status !== JOB_STATUS.OPEN) throw ApiError.badRequest('This job is no longer accepting applications');
  if (String(job.owner) === String(userId)) throw ApiError.badRequest('You cannot apply to your own job');

  const existing = await JobApplication.findOne({ job: jobId, applicant: userId }).select('_id status');
  if (existing) {
    if (existing.status === APPLICATION_STATUS.WITHDRAWN) {
      // Let a withdrawn application be revived rather than blocking forever.
      existing.status = APPLICATION_STATUS.PENDING;
      existing.coverLetter = stripTags(payload.coverLetter || '').slice(0, 2000);
      existing.proposedPrice = clampPrice(payload.proposedPrice);
      existing.availabilityNote = stripTags(payload.availabilityNote || '').slice(0, 200);
      existing.decidedAt = null;
      await existing.save();
      await JobPost.updateOne({ _id: jobId }, { $inc: { applicationCount: 1 } });
      return getById(existing._id, userId);
    }
    throw ApiError.conflict('You have already applied to this job');
  }

  let service = null;
  if (payload.serviceId && isObjectId(payload.serviceId)) {
    service = await Service.findOne({ _id: payload.serviceId, owner: userId }).select('_id');
    if (!service) throw ApiError.badRequest('That service is not yours');
  }

  const coverLetter = stripTags(payload.coverLetter || '').slice(0, 2000);
  if (coverLetter.trim().length < 10) {
    throw ApiError.badRequest('Tell the customer why you are a good fit (at least 10 characters)');
  }

  const application = await JobApplication.create({
    job: jobId,
    applicant: userId,
    jobOwner: job.owner,
    coverLetter,
    proposedPrice: clampPrice(payload.proposedPrice),
    currency: (payload.currency || job.budget?.currency || 'INR').toUpperCase().slice(0, 3),
    availabilityNote: stripTags(payload.availabilityNote || '').slice(0, 200),
    service: service?._id || null,
    matchScore: Number.isFinite(Number(payload.matchScore)) ? Number(payload.matchScore) : null,
  });

  await JobPost.updateOne({ _id: jobId }, { $inc: { applicationCount: 1 } });
  await notificationService.notify(job.owner, NOTIFICATION_TYPES.JOB_APPLICATION, {
    actorId: userId,
    actorName: await notificationService.actorName(userId),
    subject: job.title,
    jobId: String(jobId),
    data: { applicationId: String(application._id) },
  });
  emitter.toUser(job.owner, 'application:new', { jobId: String(jobId), applicationId: String(application._id) });
  return getById(application._id, userId);
}

function clampPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.min(1000000, num);
}

async function getById(applicationId, userId, { role } = {}) {
  const application = await JobApplication.findById(applicationId).populate(APPLICANT_POPULATE);
  if (!application) throw ApiError.notFound('Application not found');

  const isApplicant = String(application.applicant?._id || application.applicant) === String(userId);
  const isOwner = String(application.jobOwner) === String(userId);
  if (!isApplicant && !isOwner && role !== 'ADMIN') {
    throw ApiError.forbidden('This application is not yours');
  }

  // The owner sees the applicant's headline/skills/stats to judge fit.
  const card = applicationCard(application);
  if (isOwner || role === 'ADMIN') {
    const profile = await StudentProfile.findOne({ user: application.applicant?._id || application.applicant })
      .select('headline skills stats')
      .lean();
    card.applicantProfile = profile
      ? {
          headline: profile.headline,
          skills: (profile.skills || []).map((s) => s.name),
          stats: profile.stats,
        }
      : null;
  }
  card.role = isOwner ? 'OWNER' : 'APPLICANT';
  return card;
}

/** The job owner's inbox for one job. */
async function listForJob(userId, jobId, query = {}) {
  const job = await JobPost.findById(jobId).select('owner title');
  if (!job) throw ApiError.notFound('Job not found');
  if (String(job.owner) !== String(userId)) {
    throw ApiError.forbidden('Only the job owner can see its applications');
  }

  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { job: jobId };
  if (query.status) filter.status = query.status;

  const sort = query.sort === 'match' ? { matchScore: -1, createdAt: -1 } : { createdAt: -1 };
  const [rows, total] = await Promise.all([
    JobApplication.find(filter).populate(APPLICANT_POPULATE).sort(sort).skip(skip).limit(limit),
    JobApplication.countDocuments(filter),
  ]);

  // One extra query for all the profiles, instead of one per applicant.
  const profiles = await StudentProfile.find({
    user: { $in: rows.map((r) => r.applicant?._id || r.applicant) },
  })
    .select('user headline skills stats')
    .lean();
  const byUser = new Map(profiles.map((p) => [String(p.user), p]));

  const items = rows
    .filter((r) => r.applicant && r.applicant.accountStatus !== 'BANNED')
    .map((r) => {
      const profile = byUser.get(String(r.applicant?._id || r.applicant));
      return {
        ...applicationCard(r),
        role: 'OWNER',
        applicantProfile: profile
          ? {
              headline: profile.headline,
              skills: (profile.skills || []).map((s) => s.name),
              stats: profile.stats,
            }
          : null,
      };
    });
  return { items, total, page, limit };
}

/** The worker's own applications. */
async function listMine(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { applicant: userId };
  if (query.status) filter.status = query.status;

  const [rows, total] = await Promise.all([
    JobApplication.find(filter).populate(APPLICANT_POPULATE).sort({ createdAt: -1 }).skip(skip).limit(limit),
    JobApplication.countDocuments(filter),
  ]);
  return {
    items: rows.map((r) => ({ ...applicationCard(r), role: 'APPLICANT' })),
    total,
    page,
    limit,
  };
}

/** Owner marks an application as shortlisted (a soft "we're interested"). */
async function shortlist(userId, applicationId, { note } = {}) {
  const application = await JobApplication.findById(applicationId).populate('job', 'title status');
  if (!application) throw ApiError.notFound('Application not found');
  if (String(application.jobOwner) !== String(userId)) {
    throw ApiError.forbidden('Only the job owner can shortlist applications');
  }
  if (application.status !== APPLICATION_STATUS.PENDING) {
    throw ApiError.badRequest(`This application is already ${application.status.toLowerCase()}`);
  }

  application.status = APPLICATION_STATUS.SHORTLISTED;
  if (note) application.ownerNote = stripTags(note).slice(0, 500);
  await application.save();
  emitter.toUser(application.applicant, 'application:updated', {
    applicationId: String(application._id),
    status: application.status,
  });
  return getById(application._id, userId);
}

/** Owner accepts → requestService creates the contract. */
async function accept(userId, applicationId, { note } = {}) {
  return requestService.createFromApplication(userId, applicationId, { note });
}

async function reject(userId, applicationId, { note } = {}) {
  const application = await JobApplication.findById(applicationId).populate('job', 'title');
  if (!application) throw ApiError.notFound('Application not found');
  if (String(application.jobOwner) !== String(userId)) {
    throw ApiError.forbidden('Only the job owner can decline applications');
  }
  if ([APPLICATION_STATUS.ACCEPTED, APPLICATION_STATUS.REJECTED].includes(application.status)) {
    throw ApiError.badRequest(`This application is already ${application.status.toLowerCase()}`);
  }

  application.status = APPLICATION_STATUS.REJECTED;
  application.decidedAt = new Date();
  if (note) application.ownerNote = stripTags(note).slice(0, 500);
  await application.save();

  await notificationService.notify(application.applicant, NOTIFICATION_TYPES.JOB_APPLICATION_REJECTED, {
    actorId: userId,
    subject: application.job?.title || 'the job',
    jobId: String(application.job?._id || application.job),
  });
  emitter.toUser(application.applicant, 'application:updated', {
    applicationId: String(application._id),
    status: application.status,
  });
  return getById(application._id, userId);
}

async function withdraw(userId, applicationId) {
  const application = await JobApplication.findById(applicationId);
  if (!application) throw ApiError.notFound('Application not found');
  if (String(application.applicant) !== String(userId)) {
    throw ApiError.forbidden('You can only withdraw your own application');
  }
  if (application.status === APPLICATION_STATUS.ACCEPTED) {
    throw ApiError.badRequest('This application was accepted — cancel the request instead');
  }

  application.status = APPLICATION_STATUS.WITHDRAWN;
  application.decidedAt = new Date();
  await application.save();
  await JobPost.updateOne({ _id: application.job, applicationCount: { $gt: 0 } }, { $inc: { applicationCount: -1 } });
  return { withdrawn: true };
}

/** Badge counter for the job-owner dashboard. */
async function pendingCount(userId) {
  const count = await JobApplication.countDocuments({
    jobOwner: userId,
    status: { $in: [APPLICATION_STATUS.PENDING, APPLICATION_STATUS.SHORTLISTED] },
  });
  return { pending: count };
}

module.exports = {
  apply,
  getById,
  listForJob,
  listMine,
  shortlist,
  accept,
  reject,
  withdraw,
  pendingCount,
};
