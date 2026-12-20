'use strict';

const { JobPost, JobApplication, User, ServiceRequest } = require('../models');
const ApiError = require('../utils/ApiError');
const { jobCard } = require('../utils/serializers');
const { toStringArray, stripTags, isObjectId, escapeRegex } = require('../utils/sanitize');
const { getPagination, getSort } = require('../utils/pagination');
const { JOB_STATUS, COLLEGE_VISIBILITY, TIME_SLOTS, URGENCY, NOTIFICATION_TYPES } = require('../config/constants');
const taxonomyService = require('./taxonomyService');
const listingService = require('./serviceListingService');
const profileService = require('./profileService');
const notificationService = require('./notificationService');
const embeddingSync = require('./embeddingSyncService');

/**
 * The job marketplace: customers post what they need, workers apply.
 *
 * The mirror image of the service marketplace — same college-visibility rules,
 * same "database is the source of truth" contract. AI may recommend workers
 * for a job, but only from students that already exist.
 */

const OWNER_FIELDS = 'name avatarUrl isVerified college department year isDemo accountStatus';

function sanitiseBudget(input = {}) {
  const min = Math.max(0, Number(input.min) || 0);
  const max = Math.max(min, Number(input.max) || min);
  return {
    min,
    max,
    currency: (input.currency || 'INR').toUpperCase().slice(0, 3),
    isNegotiable: input.isNegotiable !== false,
  };
}

function futureDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

async function create(userId, payload) {
  const user = await User.findById(userId).select('college');
  if (!user) throw ApiError.notFound('Account not found');

  const openCount = await JobPost.countDocuments({ owner: userId, status: JOB_STATUS.OPEN });
  if (openCount >= 15) {
    throw ApiError.badRequest('You already have 15 open jobs — close one before posting another');
  }

  const category = await listingService.resolveCategory(payload.categoryId || payload.category);
  const requiredSkills = toStringArray(payload.requiredSkills || payload.skills, { max: 15 });
  await taxonomyService.ensureSkills(requiredSkills, { categoryId: category._id });

  const job = await JobPost.create({
    owner: userId,
    college: user.college || null,
    title: stripTags(payload.title),
    description: stripTags(payload.description),
    category: category._id,
    categorySlug: category.slug,
    requiredSkills,
    budget: sanitiseBudget(payload.budget),
    deadline: futureDate(payload.deadline),
    preferredDate: futureDate(payload.preferredDate),
    preferredTime: TIME_SLOTS.includes(payload.preferredTime) ? payload.preferredTime : null,
    durationHours: payload.durationHours ? Math.min(500, Math.max(0, Number(payload.durationHours))) : undefined,
    urgency: URGENCY.includes(payload.urgency) ? payload.urgency : 'medium',
    location: listingService.sanitiseLocation(payload.location),
    collegeVisibility: Object.values(COLLEGE_VISIBILITY).includes(payload.collegeVisibility)
      ? payload.collegeVisibility
      : COLLEGE_VISIBILITY.ALL_COLLEGES,
    attachments: (payload.attachments || []).slice(0, 5),
  });

  taxonomyService.refreshSkillUsage().catch(() => {});
  return getById(job._id, { viewerId: userId, skipView: true });
}

async function ownedJob(userId, jobId) {
  const job = await JobPost.findById(jobId);
  if (!job) throw ApiError.notFound('Job not found');
  if (String(job.owner) !== String(userId)) {
    throw ApiError.forbidden('You can only edit your own job posts');
  }
  return job;
}

async function update(userId, jobId, payload) {
  const job = await ownedJob(userId, jobId);
  if ([JOB_STATUS.COMPLETED, JOB_STATUS.CANCELLED].includes(job.status)) {
    throw ApiError.badRequest('This job is closed and can no longer be edited');
  }
  // Once someone is hired the brief is locked — changing it mid-work is unfair.
  if (job.status === JOB_STATUS.IN_PROGRESS) {
    const locked = ['title', 'description', 'requiredSkills', 'budget', 'categoryId', 'category'];
    if (locked.some((key) => payload[key] !== undefined)) {
      throw ApiError.badRequest('A job in progress can only have its deadline or notes updated');
    }
  }

  if (payload.title !== undefined) job.title = stripTags(payload.title);
  if (payload.description !== undefined) job.description = stripTags(payload.description);
  if (payload.categoryId || payload.category) {
    const category = await listingService.resolveCategory(payload.categoryId || payload.category);
    job.category = category._id;
    job.categorySlug = category.slug;
  }
  if (payload.requiredSkills || payload.skills) {
    job.requiredSkills = toStringArray(payload.requiredSkills || payload.skills, { max: 15 });
    await taxonomyService.ensureSkills(job.requiredSkills, { categoryId: job.category });
  }
  if (payload.budget) job.budget = sanitiseBudget({ ...job.budget?.toObject?.(), ...payload.budget });
  if (payload.deadline !== undefined) job.deadline = futureDate(payload.deadline);
  if (payload.preferredDate !== undefined) job.preferredDate = futureDate(payload.preferredDate);
  if (payload.preferredTime !== undefined) {
    job.preferredTime = TIME_SLOTS.includes(payload.preferredTime) ? payload.preferredTime : null;
  }
  if (payload.durationHours !== undefined) {
    job.durationHours = Math.min(500, Math.max(0, Number(payload.durationHours) || 0));
  }
  if (payload.urgency && URGENCY.includes(payload.urgency)) job.urgency = payload.urgency;
  if (payload.location) job.location = listingService.sanitiseLocation(payload.location);
  if (payload.collegeVisibility && Object.values(COLLEGE_VISIBILITY).includes(payload.collegeVisibility)) {
    job.collegeVisibility = payload.collegeVisibility;
  }
  if (payload.attachments) job.attachments = payload.attachments.slice(0, 5);

  await job.save();
  embeddingSync.markJobStale(job._id).catch(() => {});
  return getById(job._id, { viewerId: userId, skipView: true });
}

/** Close a job without deleting it, so applications keep their context. */
async function close(userId, jobId, { status = JOB_STATUS.CLOSED, reason } = {}) {
  if (![JOB_STATUS.CLOSED, JOB_STATUS.CANCELLED].includes(status)) {
    throw ApiError.badRequest('Unsupported status change');
  }
  const job = await ownedJob(userId, jobId);
  if (job.status === JOB_STATUS.IN_PROGRESS) {
    throw ApiError.badRequest('Cancel the active request first — someone is already working on this job');
  }
  job.status = status;
  if (reason) job.moderation.note = stripTags(reason).slice(0, 300);
  await job.save();

  // Pending applicants deserve to know the job is gone.
  const pending = await JobApplication.find({ job: jobId, status: 'PENDING' }).select('applicant');
  await JobApplication.updateMany({ job: jobId, status: 'PENDING' }, { $set: { status: 'REJECTED' } });
  await notificationService.notifyMany(
    pending.map((a) => a.applicant),
    NOTIFICATION_TYPES.JOB_APPLICATION_REJECTED,
    { subject: job.title, jobId: String(job._id) }
  );
  return jobCard(job);
}

async function getById(jobId, { viewerId, skipView = false } = {}) {
  const job = await JobPost.findById(jobId)
    .populate('category', 'name slug icon')
    .populate({ path: 'owner', select: OWNER_FIELDS, populate: { path: 'college', select: 'name city' } })
    .populate('college', 'name city')
    .populate('assignedWorker', 'name avatarUrl isVerified');
  if (!job || !job.owner || job.owner.accountStatus === 'BANNED') throw ApiError.notFound('Job not found');

  const isOwner = viewerId && String(job.owner._id) === String(viewerId);
  if (viewerId && !isOwner && !skipView) {
    JobPost.updateOne({ _id: jobId }, { $inc: { viewCount: 1 } }).catch(() => {});
    profileService.trackView(viewerId, 'JOB', jobId, job.categorySlug).catch(() => {});
  }

  const card = jobCard(job);
  card.isOwner = Boolean(isOwner);

  if (viewerId && !isOwner) {
    const mine = await JobApplication.findOne({ job: jobId, applicant: viewerId })
      .select('status coverLetter proposedPrice createdAt request')
      .lean();
    card.hasApplied = Boolean(mine);
    card.myApplication = mine
      ? {
          id: String(mine._id),
          status: mine.status,
          proposedPrice: mine.proposedPrice ?? null,
          createdAt: mine.createdAt,
          requestId: mine.request ? String(mine.request) : null,
        }
      : null;
  }
  return card;
}

async function list(query = {}, { viewer } = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 12, maxLimit: 48 });
  const filter = {
    status: query.status && viewer?.role === 'ADMIN' ? query.status : JOB_STATUS.OPEN,
    ...(await listingService.visibilityFilter(viewer)),
  };

  if (query.category) filter.categorySlug = String(query.category).toLowerCase();
  if (query.skills) filter.skillSlugs = { $in: toStringArray(query.skills, { lowercase: true }) };
  if (query.college && isObjectId(query.college)) filter.college = query.college;
  if (query.urgency) filter.urgency = query.urgency;
  if (query.mode) filter['location.mode'] = query.mode;
  if (query.city) filter['location.city'] = new RegExp(escapeRegex(String(query.city)), 'i');
  if (query.minBudget) filter['budget.max'] = { $gte: Number(query.minBudget) };
  if (query.maxBudget) filter['budget.min'] = { $lte: Number(query.maxBudget) };
  if (query.deadlineBefore) filter.deadline = { $lte: new Date(query.deadlineBefore) };
  if (query.q) filter.$text = { $search: String(query.q) };

  const sort = query.q
    ? { score: { $meta: 'textScore' } }
    : getSort(query.sort, ['createdAt', 'budget.max', 'deadline', 'applicationCount'], { createdAt: -1 });
  const projection = query.q ? { score: { $meta: 'textScore' } } : {};

  const [rows, total] = await Promise.all([
    JobPost.find(filter, projection)
      .populate('category', 'name slug icon')
      .populate({ path: 'owner', select: OWNER_FIELDS, populate: { path: 'college', select: 'name city' } })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    JobPost.countDocuments(filter),
  ]);

  const visible = rows.filter((j) => j.owner && j.owner.accountStatus !== 'BANNED');
  const cards = visible.map(jobCard);

  // Mark which of these the viewer has already applied to (one query, not N).
  if (viewer?._id) {
    const applied = await JobApplication.find({
      job: { $in: visible.map((j) => j._id) },
      applicant: viewer._id,
    })
      .select('job status')
      .lean();
    const byJob = new Map(applied.map((a) => [String(a.job), a.status]));
    for (const card of cards) {
      card.hasApplied = byJob.has(card.id);
      card.myApplication = byJob.has(card.id) ? { status: byJob.get(card.id) } : null;
    }
  }
  return { items: cards, total, page, limit };
}

async function listMine(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { owner: userId };
  if (query.status) filter.status = query.status;

  const [rows, total] = await Promise.all([
    JobPost.find(filter)
      .populate('category', 'name slug icon')
      .populate('assignedWorker', 'name avatarUrl isVerified')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    JobPost.countDocuments(filter),
  ]);
  return { items: rows.map(jobCard), total, page, limit };
}

/** Jobs the signed-in student has applied to, with the application status. */
async function listApplied(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { applicant: userId };
  if (query.status) filter.status = query.status;

  const [applications, total] = await Promise.all([
    JobApplication.find(filter)
      .populate({
        path: 'job',
        populate: [
          { path: 'category', select: 'name slug icon' },
          { path: 'owner', select: OWNER_FIELDS },
        ],
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    JobApplication.countDocuments(filter),
  ]);

  const items = applications
    .filter((a) => a.job)
    .map((a) => ({
      ...jobCard(a.job),
      myApplication: {
        id: String(a._id),
        status: a.status,
        proposedPrice: a.proposedPrice ?? null,
        createdAt: a.createdAt,
        requestId: a.request ? String(a.request) : null,
      },
      hasApplied: true,
    }));
  return { items, total, page, limit };
}

/** Called when a job's linked request completes. */
async function markCompleted(jobId) {
  return JobPost.updateOne(
    { _id: jobId },
    { $set: { status: JOB_STATUS.COMPLETED, completedAt: new Date() } }
  );
}

async function reopen(userId, jobId) {
  const job = await ownedJob(userId, jobId);
  if (![JOB_STATUS.CLOSED, JOB_STATUS.CANCELLED].includes(job.status)) {
    throw ApiError.badRequest('Only closed or cancelled jobs can be reopened');
  }
  const open = await ServiceRequest.countDocuments({
    job: jobId,
    status: { $in: ['PENDING', 'ACCEPTED', 'IN_PROGRESS'] },
  });
  if (open) throw ApiError.badRequest('This job still has an active request');

  job.status = JOB_STATUS.OPEN;
  job.assignedWorker = null;
  job.acceptedApplication = null;
  await job.save();
  return jobCard(job);
}

module.exports = {
  create,
  update,
  close,
  reopen,
  getById,
  list,
  listMine,
  listApplied,
  markCompleted,
  ownedJob,
  sanitiseBudget,
  OWNER_FIELDS,
};
