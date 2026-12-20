'use strict';

const { College, User, Service, JobPost } = require('../models');
const ApiError = require('../utils/ApiError');
const { containsRegex } = require('../utils/sanitize');
const { slugify } = require('./taxonomyService');

async function list({ q, city, status = 'ACTIVE', page = 1, limit = 50 } = {}) {
  const filter = {};
  if (status !== 'ALL') filter.status = status;
  if (city) filter.city = containsRegex(city);
  if (q) {
    const rx = containsRegex(q);
    filter.$or = [{ name: rx }, { shortName: rx }, { city: rx }];
  }

  const [items, total] = await Promise.all([
    College.find(filter)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    College.countDocuments(filter),
  ]);
  return { items: items.map(normalise), total };
}

function normalise(doc) {
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest };
}

async function getById(id) {
  const college = await College.findById(id).lean();
  if (!college) throw ApiError.notFound('College not found');
  return normalise(college);
}

async function getBySlug(slug) {
  const college = await College.findOne({ slug: String(slug).toLowerCase() }).lean();
  if (!college) throw ApiError.notFound('College not found');
  return normalise(college);
}

async function create(payload) {
  const slug = payload.slug ? slugify(payload.slug) : slugify(payload.name);
  if (await College.findOne({ slug })) throw ApiError.conflict('That college already exists');
  const doc = await College.create({
    ...payload,
    slug,
    emailDomains: (payload.emailDomains || []).map((d) => String(d).toLowerCase().trim()).filter(Boolean),
  });
  return doc.toJSON();
}

async function update(id, payload) {
  const update = { ...payload };
  if (payload.slug) update.slug = slugify(payload.slug);
  if (payload.emailDomains) {
    update.emailDomains = payload.emailDomains.map((d) => String(d).toLowerCase().trim()).filter(Boolean);
  }
  const doc = await College.findByIdAndUpdate(id, update, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('College not found');
  return doc.toJSON();
}

/** Public college page: headline numbers plus its most active workers. */
async function getStats(collegeId) {
  const [studentCount, verifiedCount, serviceCount, openJobCount] = await Promise.all([
    User.countDocuments({ college: collegeId, accountStatus: 'ACTIVE' }),
    User.countDocuments({ college: collegeId, isVerified: true }),
    Service.countDocuments({ college: collegeId, status: 'ACTIVE' }),
    JobPost.countDocuments({ college: collegeId, status: 'OPEN' }),
  ]);
  const stats = { studentCount, verifiedCount, serviceCount, openJobCount };
  await College.updateOne({ _id: collegeId }, { $set: { stats } });
  return stats;
}

/**
 * Colleges considered "nearby" for search widening: same city first, then the
 * same state. Returned in priority order so callers can tier their results.
 */
async function nearbyColleges(collegeId) {
  const college = await College.findById(collegeId).select('city state').lean();
  if (!college) return { sameCity: [], sameState: [] };
  const [sameCity, sameState] = await Promise.all([
    College.find({ _id: { $ne: collegeId }, city: college.city, status: 'ACTIVE' })
      .select('_id')
      .lean(),
    College.find({ _id: { $ne: collegeId }, state: college.state, city: { $ne: college.city }, status: 'ACTIVE' })
      .select('_id')
      .lean(),
  ]);
  return {
    sameCity: sameCity.map((c) => String(c._id)),
    sameState: sameState.map((c) => String(c._id)),
  };
}

/** Recompute the denormalised counters for every college. */
async function refreshAllStats() {
  const colleges = await College.find({}).select('_id').lean();
  await Promise.all(colleges.map((c) => getStats(c._id)));
  return colleges.length;
}

module.exports = {
  list,
  getById,
  getBySlug,
  create,
  update,
  getStats,
  nearbyColleges,
  refreshAllStats,
};
