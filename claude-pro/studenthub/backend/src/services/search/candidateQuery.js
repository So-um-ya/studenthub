'use strict';

const { StudentProfile, Service } = require('../../models');
const env = require('../../config/env');
const rankingConfig = require('../../config/ranking');
const { SERVICE_STATUS } = require('../../config/constants');
const { toObjectId } = require('../../utils/sanitize');
const collegeService = require('../collegeService');
const serviceListingService = require('../serviceListingService');
const { USER_FIELDS } = require('../profileService');
const { expandSkills } = require('./queryUnderstanding');

/**
 * Candidate generation — the "real data" half of hybrid search.
 *
 * Everything the AI is ever allowed to rank comes out of this file, which means
 * every result is a document that exists in MongoDB right now. The AI receives
 * a fixed candidate list and can only reorder it (see `searchService`).
 *
 * Two complementary passes build the pool:
 *   A. metadata match  — precise: skill slugs, budget, availability, college
 *   B. lexical match   — recall: the weighted text index on searchText/headline
 * Their union is de-duplicated, so an exact skill match and a "sounds like it"
 * match both get a chance to be ranked.
 */

/** Constraints that may be dropped, cheapest-signal first, to widen a search. */
const RELAXATION_ORDER = [
  { id: 'availability', label: 'ignored your preferred day and time' },
  { id: 'rating', label: 'included workers with fewer ratings' },
  { id: 'budget', label: 'widened your budget' },
  { id: 'college', label: 'looked beyond your college' },
];

const POPULATE_USER = {
  path: 'user',
  select: USER_FIELDS,
  populate: { path: 'college', select: 'name city state' },
  match: { accountStatus: 'ACTIVE' },
};

/** College scoping: same college → same city → anywhere. */
async function collegeClause(intent, viewer) {
  const collegeId = intent.collegeId || viewer?.college?._id || viewer?.college;
  if (!collegeId) return null;
  if (intent.collegeId) return { college: toObjectId(intent.collegeId) };
  if (intent.collegeScope === 'SAME_COLLEGE') return { college: toObjectId(collegeId) };
  if (intent.collegeScope === 'SAME_CITY') {
    const { sameCity } = await collegeService.nearbyColleges(collegeId);
    return { college: { $in: [toObjectId(collegeId), ...sameCity.map(toObjectId)].filter(Boolean) } };
  }
  return null;
}

/**
 * Build the layered filter. Each layer is separable so `findCandidates` can
 * drop the weakest ones when a query is too narrow to return anything.
 */
async function buildLayers(intent, viewer) {
  const now = new Date();
  const base = {
    isOpenToWork: true,
    $or: [
      { 'availability.pausedUntil': null },
      { 'availability.pausedUntil': { $lte: now } },
    ],
  };

  // Seed data is clearly marked and must never surface in a production search.
  if (env.isProd) base.isDemo = { $ne: true };
  const viewerId = toObjectId(viewer?.id || viewer?._id);
  if (viewerId) base.user = { $ne: viewerId };

  const layers = {};

  if (intent.days?.length || intent.slots?.length) {
    layers.availability = {};
    if (intent.days.length) layers.availability['availability.days'] = { $in: intent.days };
    if (intent.slots.length) layers.availability['availability.slots'] = { $in: intent.slots };
  }

  if (intent.minRating) layers.rating = { 'stats.avgRating': { $gte: intent.minRating } };

  // A worker is in budget when their floor rate fits, or they never set one.
  if (intent.budget?.max) {
    layers.budget = {
      $or: [{ 'rateRange.min': { $lte: intent.budget.max } }, { 'rateRange.min': { $in: [0, null] } }],
    };
  }

  const college = await collegeClause(intent, viewer);
  if (college) layers.college = college;

  if (intent.mode === 'ONSITE') layers.mode = { 'location.mode': { $in: ['ONSITE', 'HYBRID'] } };
  if (intent.location?.city) {
    layers.city = { 'location.city': new RegExp(`^${escapeRegExp(intent.location.city)}$`, 'i') };
  }

  return { base, layers };
}

function escapeRegExp(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Merge the base filter with the layers that are still active. */
function composeFilter(base, layers, dropped = []) {
  const parts = Object.entries(layers)
    .filter(([id]) => !dropped.includes(id))
    .map(([, clause]) => clause);
  if (!parts.length) return { ...base };
  // `$and` keeps multiple `$or` clauses (availability, budget) independent.
  return { $and: [base, ...parts] };
}

/** Pass A — precise metadata match on the expanded skill set. */
async function metadataPass(filter, skillSlugs, poolSize) {
  const withSkills = skillSlugs.length ? { $and: [filter, { skillSlugs: { $in: skillSlugs } }] } : filter;
  return StudentProfile.find(withSkills)
    .populate(POPULATE_USER)
    .sort({ 'stats.avgRating': -1, 'stats.completedJobs': -1 })
    .limit(poolSize)
    .lean({ virtuals: false });
}

/** Pass B — lexical recall through the weighted text index. */
async function lexicalPass(filter, terms, poolSize) {
  const search = terms.filter(Boolean).join(' ').trim();
  if (!search) return [];
  return StudentProfile.find(
    { $and: [filter, { $text: { $search: search } }] },
    { score: { $meta: 'textScore' } }
  )
    .populate(POPULATE_USER)
    .sort({ score: { $meta: 'textScore' } })
    .limit(poolSize)
    .lean({ virtuals: false });
}

/**
 * Generate the candidate pool, widening the query only as far as necessary.
 *
 * @returns {{profiles: object[], relaxed: object[], filterUsed: object, skillSlugs: string[]}}
 */
async function findCandidates(intent, { viewer, poolSize, minPool = 6 } = {}) {
  const size = poolSize || rankingConfig.defaults.candidatePoolSize;
  const { base, layers } = await buildLayers(intent, viewer);
  const skillSlugs = await expandSkills(intent.skills);
  const terms = [...(intent.skillNames || []), ...(intent.keywords || []), intent.serviceType].filter(
    Boolean
  );

  const droppable = RELAXATION_ORDER.filter(({ id }) => layers[id]);
  const relaxed = [];
  let dropped = [];
  let profiles = [];
  let filterUsed = composeFilter(base, layers, dropped);

  // Try strict first, then peel one constraint at a time.
  for (let attempt = 0; attempt <= droppable.length; attempt += 1) {
    filterUsed = composeFilter(base, layers, dropped);
    const [byMetadata, byText] = await Promise.all([
      metadataPass(filterUsed, skillSlugs, size),
      lexicalPass(filterUsed, terms, size),
    ]);
    profiles = union(byMetadata, byText, size);

    // No skill vocabulary matched at all: fall back to text-only recall.
    if (!profiles.length && skillSlugs.length && !terms.length) {
      profiles = await metadataPass(filterUsed, [], Math.min(size, 60));
    }
    if (profiles.length >= minPool || attempt === droppable.length) break;

    const next = droppable[attempt];
    dropped = [...dropped, next.id];
    relaxed.push(next);
  }

  return { profiles: profiles.filter((p) => p.user), relaxed, filterUsed, skillSlugs, dropped };
}

/** De-duplicate two result sets, remembering which pass found each profile. */
function union(metadataRows, textRows, cap) {
  const byId = new Map();
  for (const row of metadataRows) {
    byId.set(String(row._id), { ...row, matchedBy: ['SKILL'] });
  }
  for (const row of textRows) {
    const key = String(row._id);
    const existing = byId.get(key);
    if (existing) existing.matchedBy.push('TEXT');
    else byId.set(key, { ...row, matchedBy: ['TEXT'] });
  }
  return [...byId.values()].slice(0, cap);
}

/** One query for every candidate's services, grouped by owner (max 3 each). */
async function attachServices(profiles, viewer) {
  const ownerIds = profiles.map((p) => p.user?._id || p.user).filter(Boolean);
  if (!ownerIds.length) return new Map();

  const visibility = await serviceListingService.visibilityFilter(viewer);
  const services = await Service.find({
    $and: [{ owner: { $in: ownerIds }, status: SERVICE_STATUS.ACTIVE }, visibility],
  })
    .select('owner title description categorySlug skillSlugs price estimatedCompletion stats coverImageUrl')
    .sort({ 'stats.avgRating': -1, 'stats.completed': -1 })
    .limit(ownerIds.length * 4)
    .lean();

  const byOwner = new Map();
  for (const service of services) {
    const key = String(service.owner);
    const list = byOwner.get(key) || [];
    if (list.length < 3) list.push(service);
    byOwner.set(key, list);
  }
  return byOwner;
}

/**
 * The compact, fact-only payload sent to the AI service.
 *
 * Deliberately minimal: an id plus the facts needed to score and explain. No
 * e-mail, no phone, no exact location — the AI never needs them, so it never
 * receives them.
 */
function toAiCandidate(profile, services = [], { viewerCollegeId } = {}) {
  const user = profile.user || {};
  const collegeId = String(user.college?._id || user.college || '');
  return {
    workerId: String(user._id || user.id),
    name: user.name,
    isVerified: Boolean(user.isVerified),
    headline: profile.headline || '',
    bioSnippet: (profile.bio || '').slice(0, 300),
    skills: (profile.skills || []).map((s) => ({
      name: s.name,
      slug: s.slug,
      level: s.level,
      yearsExperience: s.yearsExperience || 0,
      endorsedJobs: s.endorsedJobs || 0,
    })),
    categories: [...new Set(services.map((s) => s.categorySlug).filter(Boolean))],
    availability: {
      days: profile.availability?.days || [],
      slots: profile.availability?.slots || [],
      note: profile.availability?.note || null,
    },
    location: {
      campus: profile.location?.campus || null,
      city: profile.location?.city || null,
      mode: profile.location?.mode || 'HYBRID',
    },
    rateRange: profile.rateRange || { min: 0, max: 0, currency: 'INR' },
    stats: {
      avgRating: profile.stats?.avgRating || 0,
      reviewCount: profile.stats?.reviewCount || 0,
      completedJobs: profile.stats?.completedJobs || 0,
      completionRate: profile.stats?.completionRate || 0,
      responseRate: profile.stats?.responseRate || 0,
      avgResponseMinutes: profile.stats?.avgResponseMinutes || 0,
    },
    sameCollege: Boolean(viewerCollegeId && collegeId && collegeId === String(viewerCollegeId)),
    collegeName: user.college?.name || null,
    services: services.map((s) => ({
      id: String(s._id),
      title: s.title,
      categorySlug: s.categorySlug || null,
      skillSlugs: s.skillSlugs || [],
      price: s.price?.amount ?? null,
      priceType: s.price?.type || null,
      currency: s.price?.currency || 'INR',
      avgRating: s.stats?.avgRating || 0,
      completed: s.stats?.completed || 0,
    })),
    matchedBy: profile.matchedBy || [],
  };
}

module.exports = {
  RELAXATION_ORDER,
  POPULATE_USER,
  buildLayers,
  composeFilter,
  metadataPass,
  lexicalPass,
  collegeClause,
  escapeRegExp,
  findCandidates,
  attachServices,
  toAiCandidate,
  union,
};

