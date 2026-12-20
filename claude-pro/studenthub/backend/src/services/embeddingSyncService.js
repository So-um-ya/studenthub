'use strict';

const crypto = require('crypto');
const { StudentProfile, Service, JobPost, User } = require('../models');
const aiClient = require('./aiClient');
const logger = require('../config/logger');

/**
 * Keeps document embeddings in sync with document content.
 *
 * Embeddings are computed by the Python AI service and cached on the document
 * alongside a hash of the text they were derived from, so we only re-embed
 * when content actually changes. If the AI service is unavailable the sync is
 * a no-op — semantic search degrades to lexical, nothing breaks.
 */

const BATCH_SIZE = 32;

function hashText(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex');
}

/**
 * The text that represents a worker for semantic matching: headline, skills
 * (repeated by level so stronger skills weigh more), bio, and their service
 * titles. Deliberately skill-forward — relevance must dominate ranking.
 */
function buildProfileText(profile, serviceTitles = []) {
  const skillPhrases = (profile.skills || []).flatMap((s) => {
    const repeats = s.level === 'EXPERT' ? 3 : s.level === 'ADVANCED' ? 2 : 1;
    return Array.from({ length: repeats }, () => s.name);
  });
  return [
    profile.headline || '',
    skillPhrases.join(', '),
    serviceTitles.join('. '),
    (profile.bio || '').slice(0, 600),
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
}

function buildServiceText(service) {
  return [service.title, (service.skills || []).join(', '), service.description?.slice(0, 800)]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
}

function buildJobText(job) {
  return [job.title, (job.requiredSkills || []).join(', '), job.description?.slice(0, 800)]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
}

/** Invalidate a profile's embedding so the next sync recomputes it. */
async function markProfileStale(userId) {
  return StudentProfile.updateOne({ user: userId }, { $set: { 'embedding.sourceHash': null } });
}

async function markServiceStale(serviceId) {
  return Service.updateOne({ _id: serviceId }, { $set: { 'embedding.sourceHash': null } });
}

async function markJobStale(jobId) {
  return JobPost.updateOne({ _id: jobId }, { $set: { 'embedding.sourceHash': null } });
}

/** Embed one batch of {id, text} rows and write the vectors back. */
async function embedBatch(Model, rows, idField = '_id') {
  if (!rows.length) return 0;
  const { vectors, model, dim } = await aiClient.embed(rows.map((r) => r.text));
  if (!Array.isArray(vectors) || vectors.length !== rows.length) {
    throw new Error(`AI service returned ${vectors?.length ?? 0} vectors for ${rows.length} texts`);
  }

  const ops = rows.map((row, index) => ({
    updateOne: {
      filter: { [idField]: row.id },
      update: {
        $set: {
          embedding: {
            vector: vectors[index],
            model,
            dim: dim || vectors[index]?.length || 0,
            sourceHash: row.hash,
            updatedAt: new Date(),
          },
        },
      },
    },
  }));
  await Model.bulkWrite(ops, { ordered: false });
  return ops.length;
}

/** Re-embed profiles whose content hash no longer matches. */
async function syncProfiles({ limit = 500, force = false } = {}) {
  if (!(await aiClient.isAvailable())) return { skipped: true, reason: 'ai-unavailable', updated: 0 };

  const profiles = await StudentProfile.find({}).limit(limit).lean();
  if (!profiles.length) return { updated: 0 };

  const serviceRows = await Service.find({
    owner: { $in: profiles.map((p) => p.user) },
    status: 'ACTIVE',
  })
    .select('owner title')
    .lean();
  const titlesByOwner = new Map();
  for (const svc of serviceRows) {
    const key = String(svc.owner);
    if (!titlesByOwner.has(key)) titlesByOwner.set(key, []);
    titlesByOwner.get(key).push(svc.title);
  }

  const pending = [];
  for (const profile of profiles) {
    const text = buildProfileText(profile, titlesByOwner.get(String(profile.user)) || []);
    if (!text.trim()) continue;
    const hash = hashText(text);
    if (!force && profile.embedding?.sourceHash === hash) continue;
    pending.push({ id: profile._id, text, hash });
  }

  let updated = 0;
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    // Sequential batches keep AI-service memory and rate limits predictable.
    // eslint-disable-next-line no-await-in-loop
    updated += await embedBatch(StudentProfile, pending.slice(i, i + BATCH_SIZE));
  }
  logger.info(`embeddingSync: ${updated} profile embeddings refreshed`);
  return { updated, considered: profiles.length };
}

async function syncServices({ limit = 800, force = false } = {}) {
  if (!(await aiClient.isAvailable())) return { skipped: true, reason: 'ai-unavailable', updated: 0 };

  const services = await Service.find({ status: { $in: ['ACTIVE', 'PAUSED'] } }).limit(limit).lean();
  const pending = [];
  for (const service of services) {
    const text = buildServiceText(service);
    if (!text.trim()) continue;
    const hash = hashText(text);
    if (!force && service.embedding?.sourceHash === hash) continue;
    pending.push({ id: service._id, text, hash });
  }

  let updated = 0;
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    // eslint-disable-next-line no-await-in-loop
    updated += await embedBatch(Service, pending.slice(i, i + BATCH_SIZE));
  }
  logger.info(`embeddingSync: ${updated} service embeddings refreshed`);
  return { updated, considered: services.length };
}

async function syncJobs({ limit = 500, force = false } = {}) {
  if (!(await aiClient.isAvailable())) return { skipped: true, reason: 'ai-unavailable', updated: 0 };

  const jobs = await JobPost.find({ status: 'OPEN' }).limit(limit).lean();
  const pending = [];
  for (const job of jobs) {
    const text = buildJobText(job);
    if (!text.trim()) continue;
    const hash = hashText(text);
    if (!force && job.embedding?.sourceHash === hash) continue;
    pending.push({ id: job._id, text, hash });
  }

  let updated = 0;
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    // eslint-disable-next-line no-await-in-loop
    updated += await embedBatch(JobPost, pending.slice(i, i + BATCH_SIZE));
  }
  return { updated, considered: jobs.length };
}

/** Embed a single profile immediately (used right after profile edits). */
async function syncOneProfile(userId) {
  if (!(await aiClient.isAvailable())) return null;
  const profile = await StudentProfile.findOne({ user: userId }).lean();
  if (!profile) return null;
  const titles = await Service.find({ owner: userId, status: 'ACTIVE' }).select('title').lean();
  const text = buildProfileText(profile, titles.map((t) => t.title));
  if (!text.trim()) return null;
  return embedBatch(StudentProfile, [{ id: profile._id, text, hash: hashText(text) }]);
}

async function syncAll(options = {}) {
  const [profiles, services, jobs] = await Promise.all([
    syncProfiles(options),
    syncServices(options),
    syncJobs(options),
  ]);
  return { profiles, services, jobs };
}

/** Coverage report surfaced on the admin dashboard. */
async function stats() {
  const [profileTotal, profileEmbedded, serviceTotal, serviceEmbedded, users] = await Promise.all([
    StudentProfile.countDocuments({}),
    StudentProfile.countDocuments({ 'embedding.sourceHash': { $ne: null, $exists: true } }),
    Service.countDocuments({ status: 'ACTIVE' }),
    Service.countDocuments({ status: 'ACTIVE', 'embedding.sourceHash': { $ne: null, $exists: true } }),
    User.countDocuments({}),
  ]);
  return {
    profiles: { total: profileTotal, embedded: profileEmbedded },
    services: { total: serviceTotal, embedded: serviceEmbedded },
    users,
    aiAvailable: await aiClient.isAvailable(),
  };
}

module.exports = {
  hashText,
  buildProfileText,
  buildServiceText,
  buildJobText,
  markProfileStale,
  markServiceStale,
  markJobStale,
  syncProfiles,
  syncServices,
  syncJobs,
  syncOneProfile,
  syncAll,
  stats,
};
