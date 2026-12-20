'use strict';

const { SearchLog, StudentProfile, JobPost } = require('../models');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const rankingConfig = require('../config/ranking');
const { workerCard } = require('../utils/serializers');
const { stripTags } = require('../utils/sanitize');
const { dayCode } = require('../utils/availability');
const { searchCache, intentCache } = require('./cache');
const aiClient = require('./aiClient');
const understanding = require('./search/queryUnderstanding');
const candidateQuery = require('./search/candidateQuery');
const localRanker = require('./search/localRanker');

/**
 * AI search orchestration — the product's core feature.
 *
 *   natural language
 *        → intent extraction        (AI service, or local heuristic fallback)
 *        → metadata filtering       (MongoDB: skills, budget, availability…)
 *        → lexical + semantic recall(text index now, vector search when Atlas)
 *        → candidate workers        (real documents, nothing else can appear)
 *        → ranking engine           (AI reorders; scores recomputed locally)
 *        → top results
 *
 * THE ANTI-HALLUCINATION GUARANTEE (spec §7)
 * ------------------------------------------
 * The AI service never touches MongoDB. It receives a fixed candidate list from
 * `candidateQuery` and may only return ids drawn from it. `validateAiResults`
 * discards anything else and logs it. Result payloads are then rebuilt from the
 * Mongoose documents we already hold — so a name, rating or skill that is not in
 * the database is structurally incapable of reaching the client.
 */

const MAX_QUERY_LENGTH = 300;
const MAX_REASON_LENGTH = 120;

function cleanQuery(raw) {
  const query = stripTags(String(raw || '')).slice(0, MAX_QUERY_LENGTH);
  if (!query.trim()) throw ApiError.badRequest('Tell us what you need help with');
  return query.replace(/\s+/g, ' ').trim();
}

function cacheKey(query, filters, viewer) {
  const college = String(viewer?.college?._id || viewer?.college || 'any');
  return `${college}::${query.toLowerCase()}::${JSON.stringify(filters || {})}`;
}

/** Intent extraction with a cached AI call and a local fallback. */
async function resolveIntent(query, viewer) {
  const context = {
    collegeId: String(viewer?.college?._id || viewer?.college || '') || null,
    collegeName: viewer?.college?.name || null,
    city: viewer?.college?.city || null,
    today: new Date().toISOString().slice(0, 10),
  };
  const key = `${query.toLowerCase()}::${context.collegeId || 'any'}`;

  try {
    const raw = await intentCache.wrap(key, () => aiClient.extractIntent(query, context));
    if (raw) {
      return { intent: understanding.normaliseIntent(raw, { rawQuery: query }), degraded: false };
    }
  } catch (err) {
    intentCache.delete(key);
    logger.warn(`intent extraction fell back to heuristics: ${err.message}`);
  }
  return { intent: await understanding.heuristicIntent(query, context), degraded: true };
}

/**
 * The gate. Only ids that were sent as candidates survive, and only the fields
 * we asked for are read back.
 */
function validateAiResults(aiPayload, candidateIds) {
  const rows = Array.isArray(aiPayload?.results) ? aiPayload.results : [];
  const allowed = new Set(candidateIds);
  const seen = new Set();
  const clean = [];
  let rejected = 0;

  for (const row of rows) {
    const workerId = String(row?.workerId ?? row?.id ?? '');
    if (!allowed.has(workerId) || seen.has(workerId)) {
      rejected += 1;
      continue;
    }
    seen.add(workerId);
    clean.push({
      workerId,
      score: localRanker.clamp01(row.matchScore ?? row.score ?? 0),
      reasons: sanitiseReasons(row.reasons),
    });
  }

  if (rejected) {
    // Never silent: an AI returning unknown ids is a bug or a prompt injection.
    logger.warn(`search: discarded ${rejected} AI result(s) not present in the candidate set`);
  }
  return { results: clean, rejected };
}

function sanitiseReasons(reasons) {
  if (!Array.isArray(reasons)) return [];
  return reasons
    .map((r) => stripTags(String(r || '')).slice(0, MAX_REASON_LENGTH))
    .filter(Boolean)
    .slice(0, 5);
}

/**
 * Suggestions for an empty result set, each verified against the database
 * before it is offered — we never suggest a widening that also returns nothing.
 */
async function buildSuggestions(intent, viewer) {
  const suggestions = [];
  const { base, layers } = await candidateQuery.buildLayers(intent, viewer);
  const skillSlugs = await understanding.expandSkills(intent.skills);
  const withSkills = (filter) =>
    skillSlugs.length ? { $and: [filter, { skillSlugs: { $in: skillSlugs } }] } : filter;

  const probes = [
    { id: 'budget', label: 'Increase your budget', drop: ['budget'] },
    { id: 'availability', label: 'Try another day or time', drop: ['availability'] },
    { id: 'college', label: 'Include nearby colleges', drop: ['college', 'city'] },
    { id: 'rating', label: 'Include newer workers', drop: ['rating'] },
  ];

  await Promise.all(
    probes
      .filter(({ drop }) => drop.some((id) => layers[id]))
      .map(async ({ id, label, drop }) => {
        const count = await StudentProfile.countDocuments(
          withSkills(candidateQuery.composeFilter(base, layers, drop))
        ).catch(() => 0);
        if (count > 0) suggestions.push({ id, label, count });
      })
  );

  // Related skills that genuinely have workers behind them.
  if (skillSlugs.length) {
    const related = await StudentProfile.aggregate([
      { $match: candidateQuery.composeFilter(base, layers, ['availability', 'budget', 'rating', 'college']) },
      { $unwind: '$skillSlugs' },
      { $match: { skillSlugs: { $nin: intent.skills || [] } } },
      { $group: { _id: '$skillSlugs', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]).catch(() => []);
    for (const row of related) {
      suggestions.push({ id: `skill:${row._id}`, label: `Search "${row._id.replace(/-/g, ' ')}"`, count: row.count });
    }
  }

  return suggestions.slice(0, 6);
}

/** Persist the search for click-through analysis and "recent searches". */
async function logSearch(entry) {
  try {
    const doc = await SearchLog.create(entry);
    return String(doc._id);
  } catch (err) {
    logger.warn(`search log failed: ${err.message}`);
    return null;
  }
}

/**
 * Run the full pipeline.
 *
 * @param {object} viewer  the signed-in user (may be null for public search)
 * @param {{query: string, filters?: object, limit?: number, explain?: boolean}} options
 */
async function aiSearch(viewer, { query, filters = {}, limit, explain = true } = {}) {
  const startedAt = Date.now();
  const cleaned = cleanQuery(query);
  const pageSize = Math.min(
    rankingConfig.defaults.maxLimit,
    Math.max(1, Number(limit) || rankingConfig.defaults.limit)
  );

  const key = cacheKey(cleaned, { ...filters, limit: pageSize }, viewer);
  const cached = searchCache.get(key);
  if (cached) {
    return { ...cached, meta: { ...cached.meta, mode: 'CACHE', tookMs: Date.now() - startedAt } };
  }

  const { intent: baseIntent, degraded } = await resolveIntent(cleaned, viewer);
  const intent = understanding.applyExplicitFilters(baseIntent, filters);

  const { profiles, relaxed, skillSlugs } = await candidateQuery.findCandidates(intent, {
    viewer,
    poolSize: rankingConfig.defaults.candidatePoolSize,
  });

  if (!profiles.length) {
    const suggestions = await buildSuggestions(intent, viewer);
    const searchId = await logSearch({
      user: viewer?.id || viewer?._id || null,
      rawQuery: cleaned,
      intent: serialisableIntent(intent),
      filters,
      resultCount: 0,
      candidateCount: 0,
      tookMs: Date.now() - startedAt,
      mode: degraded ? 'FALLBACK_LEXICAL' : 'AI',
    });
    return {
      intent: serialisableIntent(intent),
      results: [],
      meta: {
        mode: degraded ? 'FALLBACK_LEXICAL' : 'AI',
        message: 'No matching workers found',
        suggestions,
        relaxed,
        candidateCount: 0,
        total: 0,
        limit: pageSize,
        tookMs: Date.now() - startedAt,
        searchId,
      },
    };
  }

  // Candidate payloads: facts only, straight from the documents we just read.
  const servicesByOwner = await candidateQuery.attachServices(profiles, viewer);
  const viewerCollegeId = viewer?.college?._id || viewer?.college || null;
  const byWorkerId = new Map();
  const candidates = profiles.map((profile) => {
    const ownerId = String(profile.user._id);
    const services = servicesByOwner.get(ownerId) || [];
    byWorkerId.set(ownerId, { profile, services });
    return candidateQuery.toAiCandidate(profile, services, { viewerCollegeId });
  });

  const ranked = await rankCandidates({
    query: cleaned,
    intent,
    candidates,
    skillSlugs,
    limit: pageSize,
    explain,
    degraded,
  });

  const results = ranked.rows
    .map((row) => {
      const hit = byWorkerId.get(row.workerId);
      if (!hit) return null; // belt and braces: only real documents are rendered
      return workerCard({
        user: hit.profile.user,
        profile: hit.profile,
        topService: hit.services[0] || null,
        match: { score: row.score, reasons: row.reasons, breakdown: row.breakdown },
      });
    })
    .filter(Boolean);

  const payload = {
    intent: serialisableIntent(intent),
    results,
    meta: {
      mode: ranked.mode,
      candidateCount: candidates.length,
      total: results.length,
      limit: pageSize,
      relaxed,
      weights: rankingConfig.weights,
      tookMs: Date.now() - startedAt,
      aiRejected: ranked.rejected,
    },
  };

  payload.meta.searchId = await logSearch({
    user: viewer?.id || viewer?._id || null,
    rawQuery: cleaned,
    intent: payload.intent,
    filters,
    resultCount: results.length,
    candidateCount: candidates.length,
    tookMs: payload.meta.tookMs,
    mode: ranked.mode,
  });

  searchCache.set(key, payload);
  return payload;
}

/**
 * Ask the AI service to rank; fall back to the local ranker on any failure.
 * The breakdown is always recomputed locally so displayed numbers are ours.
 */
async function rankCandidates({ query, intent, candidates, skillSlugs, limit, explain, degraded }) {
  const ids = candidates.map((c) => c.workerId);
  const local = localRanker.rank(candidates, intent, { skillSlugs, limit: candidates.length });
  const localById = new Map(local.map((row) => [row.workerId, row]));

  if (!degraded) {
    try {
      const payload = await aiClient.rankCandidates({
        query,
        intent,
        candidates,
        weights: rankingConfig.weights,
        limit,
        explain,
      });
      const { results, rejected } = validateAiResults(payload, ids);
      if (results.length) {
        const rows = results.slice(0, limit).map((row) => {
          const fallback = localById.get(row.workerId);
          return {
            workerId: row.workerId,
            score: row.score || fallback?.score || 0,
            reasons: row.reasons.length ? row.reasons : fallback?.reasons || [],
            breakdown: fallback?.breakdown || null,
          };
        });
        return { rows, mode: 'AI', rejected };
      }
      return { rows: local.slice(0, limit), mode: 'AI', rejected };
    } catch (err) {
      logger.warn(`AI ranking unavailable, using local ranker: ${err.message}`);
    }
  }
  return { rows: local.slice(0, limit), mode: 'FALLBACK_LEXICAL', rejected: 0 };
}

/** Intent as stored/returned: dates become ISO strings, internals are dropped. */
function serialisableIntent(intent) {
  return {
    ...intent,
    date: intent.date ? new Date(intent.date).toISOString() : null,
  };
}

/**
 * "Who should I hire for this job?" — the same pipeline, with the intent read
 * off a real JobPost instead of a typed sentence.
 */
async function recommendForJob(userId, jobId, { limit = 8 } = {}) {
  const job = await JobPost.findById(jobId)
    .select('owner title description categorySlug skillSlugs requiredSkills budget preferredDate preferredTime urgency location college status')
    .populate('college', 'name city')
    .lean();
  if (!job) throw ApiError.notFound('Job not found');
  if (String(job.owner) !== String(userId)) {
    throw ApiError.forbidden('Only the job owner can see recommended workers');
  }

  const intent = understanding.normaliseIntent(
    {
      serviceType: job.title,
      skills: job.skillSlugs || [],
      skillNames: (job.requiredSkills || []).map((s) => s.name || s),
      categorySlugs: job.categorySlug ? [job.categorySlug] : [],
      keywords: understanding.tokenise(`${job.title} ${job.description || ''}`).slice(0, 12),
      budget: { min: job.budget?.min ?? null, max: job.budget?.max ?? null, currency: job.budget?.currency },
      date: job.preferredDate || null,
      slots: job.preferredTime ? [job.preferredTime] : [],
      urgency: job.urgency,
      mode: job.location?.mode || null,
      location: { city: job.location?.city || null },
      collegeScope: 'ANY',
      source: 'AI',
    },
    { rawQuery: job.title }
  );
  if (intent.date) intent.days = [dayCode(intent.date)];

  const viewer = { id: userId, college: job.college };
  const { profiles, skillSlugs, relaxed } = await candidateQuery.findCandidates(intent, {
    viewer,
    poolSize: 120,
  });
  if (!profiles.length) return { items: [], meta: { mode: 'FALLBACK_LEXICAL', relaxed, total: 0 } };

  const servicesByOwner = await candidateQuery.attachServices(profiles, viewer);
  const byWorkerId = new Map();
  const candidates = profiles.map((profile) => {
    const ownerId = String(profile.user._id);
    const services = servicesByOwner.get(ownerId) || [];
    byWorkerId.set(ownerId, { profile, services });
    return candidateQuery.toAiCandidate(profile, services, {
      viewerCollegeId: job.college?._id || job.college,
    });
  });

  const ranked = await rankCandidates({
    query: job.title,
    intent,
    candidates,
    skillSlugs,
    limit,
    explain: true,
    degraded: false,
  });

  const items = ranked.rows
    .map((row) => {
      const hit = byWorkerId.get(row.workerId);
      if (!hit) return null;
      return workerCard({
        user: hit.profile.user,
        profile: hit.profile,
        topService: hit.services[0] || null,
        match: { score: row.score, reasons: row.reasons, breakdown: row.breakdown },
      });
    })
    .filter(Boolean);

  return { items, meta: { mode: ranked.mode, total: items.length, relaxed, jobId: String(job._id) } };
}

/** Click-through signal: which result the student actually opened. */
async function trackClick(searchId, workerId, userId) {
  if (!searchId || !workerId) return { tracked: false };
  await SearchLog.updateOne(
    { _id: searchId, user: userId || null },
    { $addToSet: { clickedWorkers: workerId } }
  ).catch(() => {});
  return { tracked: true };
}

/** Distinct recent queries for the search bar's history dropdown. */
async function recentSearches(userId, limit = 8) {
  if (!userId) return [];
  const rows = await SearchLog.find({ user: userId, resultCount: { $gt: 0 } })
    .select('rawQuery createdAt')
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const key = row.rawQuery.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ query: row.rawQuery, at: row.createdAt });
    if (out.length >= limit) break;
  }
  return out;
}

/** Health/diagnostics for the admin dashboard. */
function status() {
  return {
    ai: aiClient.lastHealth(),
    weights: rankingConfig.weights,
    minRelevance: rankingConfig.minRelevance,
    cacheSizes: { intent: intentCache.size, search: searchCache.size },
  };
}

module.exports = {
  MAX_QUERY_LENGTH,
  cleanQuery,
  cacheKey,
  resolveIntent,
  validateAiResults,
  sanitiseReasons,
  buildSuggestions,
  aiSearch,
  rankCandidates,
  serialisableIntent,
  recommendForJob,
  trackClick,
  recentSearches,
  status,
};


