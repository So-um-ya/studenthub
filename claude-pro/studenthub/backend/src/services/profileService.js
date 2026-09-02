'use strict';

const {
  User,
  StudentProfile,
  Service,
  Review,
  Rating,
  ViewEvent,
  SavedWorker,
  College,
} = require('../models');
const ApiError = require('../utils/ApiError');
const { profileDetail, workerCard, reviewCard } = require('../utils/serializers');
const { toStringArray, stripTags } = require('../utils/sanitize');
const { getPagination, getSort } = require('../utils/pagination');
const taxonomyService = require('./taxonomyService');
const embeddingSync = require('./embeddingSyncService');
const { DAYS, TIME_SLOTS } = require('../config/constants');

const USER_FIELDS = 'name avatarUrl isVerified verificationMethod verifiedAt college department year isDemo createdAt accountStatus';

/** Full profile page for a student, including reviews and live services. */
async function getProfile(userId, { viewerId } = {}) {
  const user = await User.findById(userId)
    .select(USER_FIELDS)
    .populate('college', 'name slug city state');
  if (!user || user.accountStatus === 'BANNED') throw ApiError.notFound('Student not found');

  const [profile, services, reviews, rating, saved] = await Promise.all([
    StudentProfile.findOne({ user: userId }),
    Service.find({ owner: userId, status: 'ACTIVE' })
      .populate('category', 'name slug')
      .sort({ 'stats.requests': -1, createdAt: -1 })
      .limit(12),
    Review.find({ reviewee: userId, isVisible: true, direction: 'CUSTOMER_TO_WORKER' })
      .populate('reviewer', 'name avatarUrl isVerified')
      .populate('service', 'title')
      .sort({ createdAt: -1 })
      .limit(10),
    Rating.findOne({ user: userId }),
    viewerId ? SavedWorker.exists({ user: viewerId, worker: userId }) : null,
  ]);

  if (!profile) throw ApiError.notFound('This student has not set up a profile yet');

  // Fire-and-forget view tracking (skip self-views).
  if (viewerId && String(viewerId) !== String(userId)) {
    trackView(viewerId, 'PROFILE', userId).catch(() => {});
    StudentProfile.updateOne({ user: userId }, { $inc: { 'stats.profileViews': 1 } }).catch(() => {});
  }

  return profileDetail({ user, profile, rating, services, reviews, isSaved: Boolean(saved) });
}

/** Update the signed-in student's profile. */
async function updateProfile(userId, payload) {
  const profile = await StudentProfile.findOne({ user: userId });
  if (!profile) throw ApiError.notFound('Profile not found');

  if (payload.headline !== undefined) profile.headline = stripTags(payload.headline);
  if (payload.bio !== undefined) profile.bio = stripTags(payload.bio);
  if (payload.isOpenToWork !== undefined) profile.isOpenToWork = Boolean(payload.isOpenToWork);
  if (payload.languages) profile.languages = toStringArray(payload.languages, { max: 10 });
  if (payload.links) profile.links = { ...profile.links, ...payload.links };

  if (payload.rateRange) {
    const min = Math.max(0, Number(payload.rateRange.min) || 0);
    const max = Math.max(min, Number(payload.rateRange.max) || min);
    profile.rateRange = { min, max, currency: payload.rateRange.currency || 'INR' };
  }

  if (payload.availability) {
    profile.availability = {
      days: (payload.availability.days || []).filter((d) => DAYS.includes(d)),
      slots: (payload.availability.slots || []).filter((s) => TIME_SLOTS.includes(s)),
      note: stripTags(payload.availability.note || '').slice(0, 160),
      timezone: payload.availability.timezone || profile.availability?.timezone || 'Asia/Kolkata',
      pausedUntil: payload.availability.pausedUntil || null,
    };
  }

  if (payload.location) {
    profile.location = {
      ...profile.location?.toObject?.(),
      campus: stripTags(payload.location.campus || profile.location?.campus || ''),
      area: stripTags(payload.location.area || ''),
      city: stripTags(payload.location.city || profile.location?.city || ''),
      state: stripTags(payload.location.state || profile.location?.state || ''),
      country: payload.location.country || profile.location?.country || 'India',
      mode: payload.location.mode || profile.location?.mode || 'HYBRID',
    };
  }

  if (payload.skills) {
    profile.skills = await buildSkillList(payload.skills);
  }

  await profile.save();
  // Content changed → the profile's embedding is stale.
  embeddingSync.markProfileStale(userId).catch(() => {});
  await taxonomyService.refreshSkillUsage().catch(() => {});
  return getProfile(userId, { viewerId: userId });
}

/** Map incoming skill payloads onto canonical skills, creating unknown ones. */
async function buildSkillList(input = []) {
  const entries = input
    .map((item) => (typeof item === 'string' ? { name: item } : item))
    .filter((item) => item && item.name)
    .slice(0, 30);

  const canonical = await taxonomyService.ensureSkills(entries.map((e) => e.name));
  const bySlug = new Map(canonical.map((s) => [s.slug, s]));
  const byName = new Map(canonical.map((s) => [s.name.toLowerCase(), s]));

  const seen = new Set();
  const result = [];
  for (const entry of entries) {
    const lookup =
      bySlug.get(taxonomyService.slugify(entry.name)) || byName.get(String(entry.name).toLowerCase());
    if (!lookup || seen.has(lookup.slug)) continue;
    seen.add(lookup.slug);
    result.push({
      skill: lookup.id,
      name: lookup.name,
      slug: lookup.slug,
      level: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'].includes(entry.level)
        ? entry.level
        : 'INTERMEDIATE',
      yearsExperience: Math.min(20, Math.max(0, Number(entry.yearsExperience) || 0)),
    });
  }
  return result;
}

/** Replace the portfolio list (max 12 items). */
async function updatePortfolio(userId, items = []) {
  const profile = await StudentProfile.findOne({ user: userId });
  if (!profile) throw ApiError.notFound('Profile not found');
  profile.portfolio = items.slice(0, 12).map((item) => ({
    title: stripTags(item.title).slice(0, 120),
    description: stripTags(item.description || '').slice(0, 600),
    url: item.url || '',
    imageUrl: item.imageUrl || '',
    tags: toStringArray(item.tags, { max: 8 }),
  }));
  await profile.save();
  embeddingSync.markProfileStale(userId).catch(() => {});
  return profile.portfolio;
}

/** Browse/list workers with plain metadata filters (no AI involved). */
async function listWorkers(query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 12, maxLimit: 48 });
  const filter = { isOpenToWork: true };

  if (query.skills) filter.skillSlugs = { $in: toStringArray(query.skills, { lowercase: true }) };
  if (query.college) filter.college = query.college;
  if (query.city) filter['location.city'] = new RegExp(String(query.city), 'i');
  if (query.minRating) filter['stats.avgRating'] = { $gte: Number(query.minRating) };
  if (query.maxPrice) filter['rateRange.min'] = { $lte: Number(query.maxPrice) };
  if (query.availableDays) filter['availability.days'] = { $in: toStringArray(query.availableDays) };
  if (query.availableSlots) filter['availability.slots'] = { $in: toStringArray(query.availableSlots) };
  if (query.q) filter.$text = { $search: String(query.q) };

  const sort = query.q
    ? { score: { $meta: 'textScore' } }
    : getSort(query.sort, ['stats.avgRating', 'stats.completedJobs', 'createdAt'], {
        'stats.avgRating': -1,
        'stats.completedJobs': -1,
      });

  const projection = query.q ? { score: { $meta: 'textScore' } } : {};

  const [profiles, total] = await Promise.all([
    StudentProfile.find(filter, projection)
      .populate({
        path: 'user',
        select: USER_FIELDS,
        populate: { path: 'college', select: 'name city' },
        match: { accountStatus: 'ACTIVE' },
      })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    StudentProfile.countDocuments(filter),
  ]);

  // `match` on populate leaves user === null for filtered-out accounts.
  const visible = profiles.filter((p) => p.user);
  let verifiedOnly = visible;
  if (String(query.verifiedOnly) === 'true') {
    verifiedOnly = visible.filter((p) => p.user.isVerified);
  }

  return {
    items: verifiedOnly.map((profile) => workerCard({ user: profile.user, profile })),
    total,
    page,
    limit,
  };
}

async function listReviews(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { reviewee: userId, isVisible: true };
  if (query.direction) filter.direction = query.direction;

  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate('reviewer', 'name avatarUrl isVerified')
      .populate('service', 'title')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments(filter),
  ]);
  return { items: items.map(reviewCard), total, page, limit };
}

/** Upsert a view event (unique per user+target, refreshed on repeat views). */
async function trackView(userId, targetType, targetId, categorySlug = null) {
  return ViewEvent.findOneAndUpdate(
    { user: userId, targetType, targetId },
    { $set: { viewedAt: new Date(), categorySlug } },
    { upsert: true }
  );
}

async function toggleSaveWorker(userId, workerId, note) {
  if (String(userId) === String(workerId)) {
    throw ApiError.badRequest('You cannot save your own profile');
  }
  const worker = await User.exists({ _id: workerId, accountStatus: { $ne: 'BANNED' } });
  if (!worker) throw ApiError.notFound('Student not found');

  const existing = await SavedWorker.findOne({ user: userId, worker: workerId });
  if (existing) {
    await existing.deleteOne();
    return { saved: false };
  }
  await SavedWorker.create({ user: userId, worker: workerId, note });
  return { saved: true };
}

async function listSavedWorkers(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 12 });
  const [rows, total] = await Promise.all([
    SavedWorker.find({ user: userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    SavedWorker.countDocuments({ user: userId }),
  ]);

  const workerIds = rows.map((r) => r.worker);
  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: workerIds } }).select(USER_FIELDS).populate('college', 'name city'),
    StudentProfile.find({ user: { $in: workerIds } }),
  ]);
  const profileByUser = new Map(profiles.map((p) => [String(p.user), p]));

  const items = users.map((user) =>
    workerCard({ user, profile: profileByUser.get(String(user._id)) })
  );
  return { items, total, page, limit };
}

/** Update the User-level fields a student may change about themselves. */
async function updateAccount(userId, payload) {
  const update = {};
  if (payload.name) update.name = stripTags(payload.name).slice(0, 80);
  if (payload.department !== undefined) update.department = stripTags(payload.department).slice(0, 100);
  if (payload.year !== undefined) update.year = payload.year;
  if (payload.avatarUrl !== undefined) update.avatarUrl = payload.avatarUrl;
  if (payload.settings) update.settings = payload.settings;

  if (payload.collegeId) {
    const college = await College.findById(payload.collegeId).select('_id name city state country');
    if (!college) throw ApiError.badRequest('That college does not exist');
    update.college = college._id;
    // Changing college invalidates a college-email verification.
    update.isVerified = false;
    update.verificationMethod = 'NONE';
    await StudentProfile.updateOne(
      { user: userId },
      { $set: { college: college._id, 'location.campus': college.name, 'location.city': college.city } }
    );
  }

  const user = await User.findByIdAndUpdate(userId, update, { new: true, runValidators: true })
    .select(USER_FIELDS)
    .populate('college', 'name slug city state');
  if (!user) throw ApiError.notFound('Account not found');
  return user.toJSON();
}

module.exports = {
  getProfile,
  updateProfile,
  updatePortfolio,
  listWorkers,
  listReviews,
  trackView,
  toggleSaveWorker,
  listSavedWorkers,
  updateAccount,
  buildSkillList,
  USER_FIELDS,
};
