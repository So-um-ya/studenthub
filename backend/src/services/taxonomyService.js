'use strict';

const { Category, Skill, Service, JobPost, StudentProfile } = require('../models');
const ApiError = require('../utils/ApiError');
const { containsRegex, toStringArray } = require('../utils/sanitize');

/** Categories and skills — the shared vocabulary of the marketplace. */

function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function listCategories({ includeInactive = false, withCounts = true } = {}) {
  const filter = includeInactive ? {} : { isActive: true };
  const categories = await Category.find(filter).sort({ order: 1, name: 1 }).lean();
  if (!withCounts) return categories.map(normalise);

  const [serviceRows, jobRows] = await Promise.all([
    Service.aggregate([
      { $match: { status: 'ACTIVE' } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
    JobPost.aggregate([{ $match: { status: 'OPEN' } }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
  ]);
  const services = new Map(serviceRows.map((r) => [String(r._id), r.count]));
  const jobs = new Map(jobRows.map((r) => [String(r._id), r.count]));

  return categories.map((cat) =>
    normalise({
      ...cat,
      stats: {
        ...cat.stats,
        serviceCount: services.get(String(cat._id)) || 0,
        jobCount: jobs.get(String(cat._id)) || 0,
      },
    })
  );
}

function normalise(doc) {
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest };
}

async function getCategoryBySlug(slug) {
  const category = await Category.findOne({ slug: String(slug).toLowerCase() }).lean();
  if (!category) throw ApiError.notFound('Category not found');
  return normalise(category);
}

async function createCategory(payload) {
  const slug = payload.slug ? slugify(payload.slug) : slugify(payload.name);
  const exists = await Category.findOne({ slug });
  if (exists) throw ApiError.conflict('A category with that slug already exists');
  const doc = await Category.create({
    ...payload,
    slug,
    keywords: toStringArray(payload.keywords, { lowercase: true }),
  });
  return doc.toJSON();
}

async function updateCategory(id, payload) {
  const update = { ...payload };
  if (payload.keywords) update.keywords = toStringArray(payload.keywords, { lowercase: true });
  if (payload.slug) update.slug = slugify(payload.slug);
  const doc = await Category.findByIdAndUpdate(id, update, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Category not found');
  return doc.toJSON();
}

async function listSkills({ q, categoryId, limit = 100, popular = false } = {}) {
  const filter = { isActive: true };
  if (categoryId) filter.category = categoryId;
  if (q) {
    const rx = containsRegex(q);
    filter.$or = [{ name: rx }, { aliases: rx }, { slug: rx }];
  }
  const sort = popular ? { usageCount: -1, name: 1 } : { name: 1 };
  const skills = await Skill.find(filter)
    .select('name slug aliases category usageCount description')
    .sort(sort)
    .limit(Math.min(limit, 300))
    .lean();
  return skills.map(normalise);
}

/**
 * Resolve free-text skill names to canonical skills, reporting which inputs
 * were unknown so callers can decide whether to create them.
 */
async function resolveSkills(names = []) {
  const wanted = toStringArray(names, { lowercase: true });
  if (!wanted.length) return { resolved: [], unknown: [] };

  const slugs = wanted.map(slugify);
  const found = await Skill.find({
    $or: [{ slug: { $in: slugs } }, { aliases: { $in: wanted } }, { name: { $in: wanted } }],
  })
    .select('name slug aliases category')
    .lean();

  const matchedInputs = new Set();
  for (const skill of found) {
    for (const input of wanted) {
      if (
        skill.slug === slugify(input) ||
        skill.aliases?.includes(input) ||
        skill.name.toLowerCase() === input
      ) {
        matchedInputs.add(input);
      }
    }
  }

  return {
    resolved: found.map(normalise),
    unknown: wanted.filter((w) => !matchedInputs.has(w)),
  };
}

/**
 * Register skills a student typed that do not exist yet. Kept deliberately
 * permissive (students know their own tools) but normalised so the taxonomy
 * does not fragment into "React"/"react js"/"ReactJS".
 */
async function ensureSkills(names = [], { categoryId = null } = {}) {
  const { resolved, unknown } = await resolveSkills(names);
  if (!unknown.length) return resolved;

  const created = [];
  for (const name of unknown) {
    const slug = slugify(name);
    if (!slug) continue;
    // eslint-disable-next-line no-await-in-loop
    const doc = await Skill.findOneAndUpdate(
      { slug },
      {
        $setOnInsert: {
          name: titleCase(name),
          slug,
          category: categoryId,
          aliases: [name],
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
    created.push(normalise(doc.toObject()));
  }
  return [...resolved, ...created];
}

function titleCase(value) {
  return String(value)
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Recount how many profiles claim each skill (used by "popular skills"). */
async function refreshSkillUsage() {
  const rows = await StudentProfile.aggregate([
    { $unwind: '$skillSlugs' },
    { $group: { _id: '$skillSlugs', count: { $sum: 1 } } },
  ]);
  await Promise.all(
    rows.map((row) => Skill.updateOne({ slug: row._id }, { $set: { usageCount: row.count } }))
  );
  return rows.length;
}

module.exports = {
  slugify,
  listCategories,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  listSkills,
  resolveSkills,
  ensureSkills,
  refreshSkillUsage,
};
