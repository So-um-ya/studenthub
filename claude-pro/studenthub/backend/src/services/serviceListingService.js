'use strict';

const { Service, User, Category, Review, ServiceRequest } = require('../models');
const ApiError = require('../utils/ApiError');
const { serviceCard, reviewCard } = require('../utils/serializers');
const { toStringArray, stripTags, isObjectId } = require('../utils/sanitize');
const { getPagination, getSort } = require('../utils/pagination');
const { SERVICE_STATUS, PRICING_TYPES, COLLEGE_VISIBILITY, DAYS, TIME_SLOTS } = require('../config/constants');
const taxonomyService = require('./taxonomyService');
const collegeService = require('./collegeService');
const embeddingSync = require('./embeddingSyncService');
const profileService = require('./profileService');

/**
 * The service marketplace: what students publish and browse.
 *
 * Everything here is plain MongoDB — no AI. AI search reuses these same
 * documents through searchService, which is what guarantees that AI results
 * and browse results can never disagree about what exists.
 */

const OWNER_FIELDS = 'name avatarUrl isVerified college department year isDemo accountStatus';

/** Accept either a category id or a slug, so the API is forgiving. */
async function resolveCategory(input) {
  if (!input) throw ApiError.badRequest('A category is required');
  const query = isObjectId(input) ? { _id: input } : { slug: String(input).toLowerCase() };
  const category = await Category.findOne(query).select('_id name slug');
  if (!category) throw ApiError.badRequest('That category does not exist');
  return category;
}

/**
 * Which services a given viewer is allowed to see. Owners restrict reach to
 * their own college or city; unauthenticated visitors only see open listings.
 */
async function visibilityFilter(viewer) {
  if (viewer?.role === 'ADMIN') return {};
  const collegeId = viewer?.college?._id || viewer?.college;
  if (!collegeId) return { collegeVisibility: COLLEGE_VISIBILITY.ALL_COLLEGES };

  const { sameCity } = await collegeService.nearbyColleges(collegeId);
  return {
    $or: [
      { collegeVisibility: COLLEGE_VISIBILITY.ALL_COLLEGES },
      { collegeVisibility: COLLEGE_VISIBILITY.SAME_COLLEGE, college: collegeId },
      {
        collegeVisibility: COLLEGE_VISIBILITY.SAME_CITY,
        college: { $in: [collegeId, ...sameCity] },
      },
    ],
  };
}

function sanitisePrice(price = {}) {
  const type = Object.values(PRICING_TYPES).includes(price.type) ? price.type : PRICING_TYPES.FIXED;
  return {
    amount: Math.max(0, Math.min(1000000, Number(price.amount) || 0)),
    currency: (price.currency || 'INR').toUpperCase().slice(0, 3),
    type,
    minHours: type === PRICING_TYPES.HOURLY ? Math.max(0, Number(price.minHours) || 1) : 1,
  };
}

function sanitiseAvailability(input = {}) {
  return {
    days: (input.days || []).filter((d) => DAYS.includes(d)),
    slots: (input.slots || []).filter((s) => TIME_SLOTS.includes(s)),
    note: stripTags(input.note || '').slice(0, 160),
    timezone: input.timezone || 'Asia/Kolkata',
  };
}

function sanitiseLocation(input = {}) {
  // Approximate only — campus/area/city. Street addresses are never collected.
  return {
    campus: stripTags(input.campus || '').slice(0, 120),
    area: stripTags(input.area || '').slice(0, 120),
    city: stripTags(input.city || '').slice(0, 80),
    state: stripTags(input.state || '').slice(0, 80),
    country: input.country || 'India',
    mode: ['ONSITE', 'REMOTE', 'HYBRID'].includes(input.mode) ? input.mode : 'HYBRID',
  };
}

/** Publish a new service for the signed-in student. */
async function create(userId, payload) {
  const user = await User.findById(userId).select('college isVerified');
  if (!user) throw ApiError.notFound('Account not found');

  const activeCount = await Service.countDocuments({
    owner: userId,
    status: { $in: [SERVICE_STATUS.ACTIVE, SERVICE_STATUS.PAUSED, SERVICE_STATUS.DRAFT] },
  });
  if (activeCount >= 20) {
    throw ApiError.badRequest('You already have 20 live services — archive one to add another');
  }

  const category = await resolveCategory(payload.categoryId || payload.category);
  const skills = toStringArray(payload.skills, { max: 15 });
  await taxonomyService.ensureSkills(skills, { categoryId: category._id });

  const service = await Service.create({
    owner: userId,
    college: user.college || null,
    title: stripTags(payload.title),
    description: stripTags(payload.description),
    category: category._id,
    categorySlug: category.slug,
    skills,
    price: sanitisePrice(payload.price),
    estimatedCompletion: {
      value: Math.max(0, Number(payload.estimatedCompletion?.value) || 1),
      unit: ['HOURS', 'DAYS', 'WEEKS'].includes(payload.estimatedCompletion?.unit)
        ? payload.estimatedCompletion.unit
        : 'DAYS',
    },
    availability: sanitiseAvailability(payload.availability),
    location: sanitiseLocation(payload.location),
    collegeVisibility: Object.values(COLLEGE_VISIBILITY).includes(payload.collegeVisibility)
      ? payload.collegeVisibility
      : COLLEGE_VISIBILITY.ALL_COLLEGES,
    portfolio: (payload.portfolio || []).slice(0, 8).map((item) => ({
      title: stripTags(item.title || '').slice(0, 120),
      description: stripTags(item.description || '').slice(0, 600),
      url: item.url || '',
      imageUrl: item.imageUrl || '',
      tags: toStringArray(item.tags, { max: 8 }),
    })),
    coverImageUrl: payload.coverImageUrl || '',
    status: payload.status === SERVICE_STATUS.DRAFT ? SERVICE_STATUS.DRAFT : SERVICE_STATUS.ACTIVE,
  });

  // A new service changes what its owner is known for.
  embeddingSync.markProfileStale(userId).catch(() => {});
  taxonomyService.refreshSkillUsage().catch(() => {});
  return getById(service._id, { viewerId: userId, skipView: true });
}

/** Load the owner's own service document, enforcing ownership. */
async function ownedService(userId, serviceId) {
  const service = await Service.findById(serviceId);
  if (!service) throw ApiError.notFound('Service not found');
  if (String(service.owner) !== String(userId)) {
    throw ApiError.forbidden('You can only edit your own services');
  }
  return service;
}

async function update(userId, serviceId, payload) {
  const service = await ownedService(userId, serviceId);

  if (payload.title !== undefined) service.title = stripTags(payload.title);
  if (payload.description !== undefined) service.description = stripTags(payload.description);
  if (payload.categoryId || payload.category) {
    const category = await resolveCategory(payload.categoryId || payload.category);
    service.category = category._id;
    service.categorySlug = category.slug;
  }
  if (payload.skills) {
    service.skills = toStringArray(payload.skills, { max: 15 });
    await taxonomyService.ensureSkills(service.skills, { categoryId: service.category });
  }
  if (payload.price) service.price = sanitisePrice({ ...service.price?.toObject?.(), ...payload.price });
  if (payload.estimatedCompletion) {
    service.estimatedCompletion = {
      value: Math.max(0, Number(payload.estimatedCompletion.value) || 1),
      unit: ['HOURS', 'DAYS', 'WEEKS'].includes(payload.estimatedCompletion.unit)
        ? payload.estimatedCompletion.unit
        : service.estimatedCompletion?.unit || 'DAYS',
    };
  }
  if (payload.availability) service.availability = sanitiseAvailability(payload.availability);
  if (payload.location) service.location = sanitiseLocation(payload.location);
  if (payload.collegeVisibility && Object.values(COLLEGE_VISIBILITY).includes(payload.collegeVisibility)) {
    service.collegeVisibility = payload.collegeVisibility;
  }
  if (payload.coverImageUrl !== undefined) service.coverImageUrl = payload.coverImageUrl;
  if (payload.portfolio) {
    service.portfolio = payload.portfolio.slice(0, 8).map((item) => ({
      title: stripTags(item.title || '').slice(0, 120),
      description: stripTags(item.description || '').slice(0, 600),
      url: item.url || '',
      imageUrl: item.imageUrl || '',
      tags: toStringArray(item.tags, { max: 8 }),
    }));
  }

  await service.save();
  embeddingSync.markServiceStale(service._id).catch(() => {});
  embeddingSync.markProfileStale(userId).catch(() => {});
  return getById(service._id, { viewerId: userId, skipView: true });
}

/** Owners may pause/resume/archive; SUSPENDED is reserved for admins. */
async function setStatus(userId, serviceId, status) {
  const allowed = [SERVICE_STATUS.ACTIVE, SERVICE_STATUS.PAUSED, SERVICE_STATUS.ARCHIVED, SERVICE_STATUS.DRAFT];
  if (!allowed.includes(status)) throw ApiError.badRequest('Unsupported status change');

  const service = await ownedService(userId, serviceId);
  if (service.status === SERVICE_STATUS.SUSPENDED) {
    throw ApiError.forbidden('This service was suspended by a moderator and cannot be changed');
  }
  service.status = status;
  await service.save();
  embeddingSync.markProfileStale(userId).catch(() => {});
  return serviceCard(service);
}

/** Archive rather than delete: requests and reviews must keep their context. */
async function archive(userId, serviceId) {
  const openRequests = await ServiceRequest.countDocuments({
    service: serviceId,
    status: { $in: ['PENDING', 'ACCEPTED', 'IN_PROGRESS'] },
  });
  if (openRequests > 0) {
    throw ApiError.badRequest(
      `Finish or cancel the ${openRequests} open request(s) for this service before archiving it`
    );
  }
  return setStatus(userId, serviceId, SERVICE_STATUS.ARCHIVED);
}

async function getById(serviceId, { viewerId, skipView = false } = {}) {
  const service = await Service.findById(serviceId)
    .populate('category', 'name slug icon')
    .populate({ path: 'owner', select: OWNER_FIELDS, populate: { path: 'college', select: 'name city' } });
  if (!service || !service.owner) throw ApiError.notFound('Service not found');
  if (service.owner.accountStatus === 'BANNED') throw ApiError.notFound('Service not found');

  const isOwner = viewerId && String(service.owner._id) === String(viewerId);
  const hidden = [SERVICE_STATUS.ARCHIVED, SERVICE_STATUS.DRAFT, SERVICE_STATUS.SUSPENDED];
  if (!isOwner && hidden.includes(service.status)) {
    throw ApiError.notFound('This service is no longer available');
  }

  const reviews = await Review.find({ service: serviceId, isVisible: true })
    .populate('reviewer', 'name avatarUrl isVerified')
    .sort({ createdAt: -1 })
    .limit(6);

  if (viewerId && !isOwner && !skipView) {
    Service.updateOne({ _id: serviceId }, { $inc: { 'stats.views': 1 } }).catch(() => {});
    profileService.trackView(viewerId, 'SERVICE', serviceId, service.categorySlug).catch(() => {});
  }

  return {
    ...serviceCard(service),
    reviews: reviews.map(reviewCard),
    isOwner: Boolean(isOwner),
  };
}

/** Browse/filter the service marketplace. */
async function list(query = {}, { viewer } = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 12, maxLimit: 48 });
  const filter = { status: SERVICE_STATUS.ACTIVE, ...(await visibilityFilter(viewer)) };

  if (query.category) filter.categorySlug = String(query.category).toLowerCase();
  if (query.skills) filter.skillSlugs = { $in: toStringArray(query.skills, { lowercase: true }) };
  if (query.college && isObjectId(query.college)) filter.college = query.college;
  if (query.owner && isObjectId(query.owner)) filter.owner = query.owner;
  if (query.pricingType) filter['price.type'] = query.pricingType;
  if (query.minRating) filter['stats.avgRating'] = { $gte: Number(query.minRating) };
  if (query.city) filter['location.city'] = new RegExp(String(query.city).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (query.mode) filter['location.mode'] = query.mode;

  const priceFilter = {};
  if (query.minPrice) priceFilter.$gte = Number(query.minPrice);
  if (query.maxPrice) priceFilter.$lte = Number(query.maxPrice);
  if (Object.keys(priceFilter).length) filter['price.amount'] = priceFilter;

  if (query.q) filter.$text = { $search: String(query.q) };

  const sort = query.q
    ? { score: { $meta: 'textScore' } }
    : getSort(query.sort, ['createdAt', 'price.amount', 'stats.avgRating', 'stats.requests'], {
        'stats.requests': -1,
        createdAt: -1,
      });
  const projection = query.q ? { score: { $meta: 'textScore' } } : {};

  const [rows, total] = await Promise.all([
    Service.find(filter, projection)
      .populate('category', 'name slug icon')
      .populate({ path: 'owner', select: OWNER_FIELDS, populate: { path: 'college', select: 'name city' } })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Service.countDocuments(filter),
  ]);

  const visible = rows.filter((s) => s.owner && s.owner.accountStatus !== 'BANNED');
  return { items: visible.map(serviceCard), total, page, limit };
}

/** The owner's own list — includes drafts, paused and archived services. */
async function listMine(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { owner: userId };
  if (query.status) filter.status = query.status;

  const [rows, total] = await Promise.all([
    Service.find(filter)
      .populate('category', 'name slug icon')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit),
    Service.countDocuments(filter),
  ]);
  return { items: rows.map(serviceCard), total, page, limit };
}

/** "More like this" — same category or overlapping skills, never the same owner. */
async function similar(serviceId, { limit = 6 } = {}) {
  const service = await Service.findById(serviceId).select('categorySlug skillSlugs owner').lean();
  if (!service) return [];
  const rows = await Service.find({
    _id: { $ne: serviceId },
    owner: { $ne: service.owner },
    status: SERVICE_STATUS.ACTIVE,
    collegeVisibility: COLLEGE_VISIBILITY.ALL_COLLEGES,
    $or: [
      { categorySlug: service.categorySlug },
      { skillSlugs: { $in: service.skillSlugs || [] } },
    ],
  })
    .populate('category', 'name slug icon')
    .populate({ path: 'owner', select: OWNER_FIELDS })
    .sort({ 'stats.avgRating': -1, 'stats.requests': -1 })
    .limit(limit);
  return rows.filter((s) => s.owner).map(serviceCard);
}

module.exports = {
  create,
  update,
  setStatus,
  archive,
  getById,
  list,
  listMine,
  similar,
  visibilityFilter,
  resolveCategory,
  sanitiseAvailability,
  sanitiseLocation,
  sanitisePrice,
  OWNER_FIELDS,
};
