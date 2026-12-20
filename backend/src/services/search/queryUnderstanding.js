'use strict';

const { Skill, Category } = require('../../models');
const { DAYS, TIME_SLOTS, URGENCY } = require('../../config/constants');
const { toStringArray } = require('../../utils/sanitize');
const { resolveRelativeDate, dayCode, slotFromPhrase } = require('../../utils/availability');
const { TTLCache } = require('../cache');
const taxonomyService = require('../taxonomyService');

/**
 * Query understanding.
 *
 * Two jobs, both of which produce the *same* intent shape:
 *   1. `normaliseIntent` — coerce whatever the Python AI service returned into
 *      a shape the rest of the backend can trust. AI output is untrusted input:
 *      unknown keys are dropped, enums are validated, numbers are clamped.
 *   2. `heuristicIntent` — extract intent locally when the AI service is down,
 *      so natural-language search degrades instead of failing.
 *
 * Skill and category vocabulary always comes from MongoDB (`Skill.aliases`,
 * `Category.keywords`) — never from a hardcoded synonym table — so the taxonomy
 * the students actually use is the taxonomy search understands.
 */

const STOP_WORDS = new Set([
  'i', 'me', 'my', 'we', 'a', 'an', 'the', 'need', 'want', 'looking', 'for', 'someone', 'who',
  'can', 'help', 'with', 'to', 'and', 'or', 'of', 'in', 'on', 'at', 'by', 'is', 'are', 'be',
  'please', 'find', 'get', 'make', 'do', 'doing', 'have', 'has', 'good', 'best', 'any', 'some',
  'student', 'students', 'worker', 'workers', 'from', 'that', 'this', 'it', 'about', 'under',
  'below', 'within', 'around', 'near', 'me', 'asap', 'urgently', 'rs', 'inr', 'budget', 'price',
]);

const EMPTY_INTENT = {
  rawQuery: '',
  serviceType: null,
  skills: [],
  skillNames: [],
  categorySlugs: [],
  keywords: [],
  budget: { min: null, max: null, currency: 'INR' },
  date: null,
  days: [],
  slots: [],
  urgency: 'medium',
  mode: null,
  location: { city: null, area: null, campus: null },
  collegeScope: 'ANY',
  minRating: null,
  verifiedOnly: false,
  confidence: 0,
  source: 'HEURISTIC',
};

function clamp(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(max, Math.max(min, num));
}

function pickEnum(value, allowed, fallback = null) {
  const upper = String(value ?? '').toUpperCase();
  return allowed.includes(upper) ? upper : fallback;
}

function cleanText(value, max = 120) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max) || null;
}

/** Coerce an AI-supplied intent object into the canonical, safe shape. */
function normaliseIntent(raw = {}, { rawQuery = '' } = {}) {
  const budget = raw.budget || {};
  const location = raw.location || {};
  const min = clamp(budget.min, 0, 10_000_000);
  const max = clamp(budget.max, 0, 10_000_000);

  return {
    ...EMPTY_INTENT,
    rawQuery: String(rawQuery || raw.rawQuery || '').slice(0, 500),
    serviceType: cleanText(raw.serviceType, 80),
    skills: toStringArray(raw.skills, { lowercase: true, max: 12 }),
    skillNames: toStringArray(raw.skillNames, { max: 12 }),
    categorySlugs: toStringArray(raw.categorySlugs || raw.categories, { lowercase: true, max: 6 }),
    keywords: toStringArray(raw.keywords, { lowercase: true, max: 15 }),
    budget: {
      min,
      max: min !== null && max !== null && max < min ? min : max,
      currency: String(budget.currency || 'INR').toUpperCase().slice(0, 3),
    },
    date: parseDate(raw.date),
    days: toStringArray(raw.days, { max: 7 })
      .map((d) => String(d).toUpperCase().slice(0, 3))
      .filter((d) => DAYS.includes(d)),
    slots: toStringArray(raw.slots || raw.timeSlots, { max: 4 })
      .map((s) => String(s).toUpperCase())
      .filter((s) => TIME_SLOTS.includes(s)),
    urgency: URGENCY.includes(String(raw.urgency).toLowerCase())
      ? String(raw.urgency).toLowerCase()
      : 'medium',
    mode: pickEnum(raw.mode, ['ONSITE', 'REMOTE', 'HYBRID']),
    location: {
      city: cleanText(location.city, 80),
      area: cleanText(location.area, 80),
      campus: cleanText(location.campus, 120),
    },
    collegeScope: pickEnum(raw.collegeScope, ['SAME_COLLEGE', 'SAME_CITY', 'ANY'], 'ANY'),
    minRating: clamp(raw.minRating, 0, 5),
    verifiedOnly: Boolean(raw.verifiedOnly),
    confidence: clamp(raw.confidence, 0, 1) ?? 0.5,
    source: raw.source === 'AI' || raw.source === undefined ? 'AI' : 'HEURISTIC',
  };
}

function parseDate(value) {
  if (!value) return null;
  const direct = new Date(value);
  if (!Number.isNaN(direct.getTime())) return direct;
  return resolveRelativeDate(value);
}

/** Meaningful tokens, stop-words removed. */
function tokenise(query) {
  return String(query || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

/** "under 800", "₹500-1000", "1500 rupees", "budget 2k". */
function parseBudget(query) {
  const text = String(query || '').toLowerCase().replace(/,/g, '');
  const num = (raw) => {
    const value = Number(String(raw).replace(/k$/, '')) * (/k$/.test(raw) ? 1000 : 1);
    return Number.isFinite(value) ? value : null;
  };

  const range = text.match(/(?:₹|rs\.?|inr)?\s*(\d+k?)\s*(?:-|to|–)\s*(?:₹|rs\.?|inr)?\s*(\d+k?)/);
  if (range) {
    const a = num(range[1]);
    const b = num(range[2]);
    if (a !== null && b !== null) return { min: Math.min(a, b), max: Math.max(a, b), currency: 'INR' };
  }

  const upper = text.match(/(?:under|below|less than|max|upto|up to|within|budget of|budget)\s*(?:₹|rs\.?|inr)?\s*(\d+k?)/);
  if (upper) return { min: null, max: num(upper[1]), currency: 'INR' };

  const lower = text.match(/(?:above|over|more than|at least|minimum)\s*(?:₹|rs\.?|inr)?\s*(\d+k?)/);
  if (lower) return { min: num(lower[1]), max: null, currency: 'INR' };

  const bare = text.match(/(?:₹|rs\.?\s?|inr\s?)(\d+k?)|(\d+k?)\s*(?:rupees|rs\b|inr\b)/);
  if (bare) return { min: null, max: num(bare[1] || bare[2]), currency: 'INR' };

  return { min: null, max: null, currency: 'INR' };
}

/** Day and slot hints ("saturday evening", "tomorrow", "weekends"). */
function parseSchedule(query) {
  const text = String(query || '').toLowerCase();
  const days = new Set();
  const names = { sun: 'SUN', mon: 'MON', tue: 'TUE', wed: 'WED', thu: 'THU', fri: 'FRI', sat: 'SAT' };
  for (const [needle, code] of Object.entries(names)) {
    if (new RegExp(`\\b${needle}`).test(text)) days.add(code);
  }
  if (/weekend/.test(text)) {
    days.add('SAT');
    days.add('SUN');
  }
  if (/weekday|working day/.test(text)) ['MON', 'TUE', 'WED', 'THU', 'FRI'].forEach((d) => days.add(d));

  const date = resolveRelativeDate(
    (text.match(/today|tonight|tomorrow|day after tomorrow|next week|this weekend|weekend/) || [])[0]
  );
  if (date) days.add(dayCode(date));

  const slot = slotFromPhrase(text);
  return { days: [...days], slots: slot ? [slot] : [], date };
}

function parseUrgency(query) {
  const text = String(query || '').toLowerCase();
  if (/asap|urgent|today|tonight|right now|immediately|by tomorrow/.test(text)) return 'high';
  if (/no rush|whenever|flexible|next week|next month/.test(text)) return 'low';
  return 'medium';
}

function parseMode(query) {
  const text = String(query || '').toLowerCase();
  if (/\bonline\b|\bremote\b|over (?:zoom|call|google meet)|virtually/.test(text)) return 'REMOTE';
  if (/in person|in-person|on campus|onsite|on-site|face to face|meet up/.test(text)) return 'ONSITE';
  return null;
}

function parseCollegeScope(query) {
  const text = String(query || '').toLowerCase();
  if (/my college|same college|my campus|in my hostel|on my campus/.test(text)) return 'SAME_COLLEGE';
  if (/my city|nearby|near me|around me|close by/.test(text)) return 'SAME_CITY';
  return 'ANY';
}

function parseMinRating(query) {
  const match = String(query || '').match(/(\d(?:\.\d)?)\s*(?:\+|star|stars|★)/);
  const value = match ? clamp(match[1], 0, 5) : null;
  return value && value > 1 ? value : null;
}

/**
 * The skill/category vocabulary changes rarely but is read on every fallback
 * query, so it is cached for five minutes rather than re-fetched per search.
 */
const vocabularyCache = new TTLCache({ ttlMs: 5 * 60_000, maxEntries: 1 });

function loadVocabulary() {
  return vocabularyCache.wrap('vocab', async () => {
    const [skills, categories] = await Promise.all([
      Skill.find({ isActive: true }).select('name slug aliases').limit(2000).lean(),
      Category.find({ isActive: true }).select('name slug keywords').limit(200).lean(),
    ]);
    return { skills, categories };
  });
}

/**
 * Match query tokens against the real skill and category vocabulary.
 * Multi-word skills ("machine learning") are matched against the whole query;
 * single-word ones against the token list.
 */
async function matchTaxonomy(query, tokens) {
  const text = String(query || '').toLowerCase();
  const { skills, categories } = await loadVocabulary();

  const tokenSet = new Set(tokens);
  const hit = (phrase) => {
    const needle = String(phrase || '').toLowerCase().trim();
    if (!needle) return false;
    return needle.includes(' ') || needle.includes('-')
      ? text.includes(needle)
      : tokenSet.has(needle);
  };

  const matchedSkills = skills.filter(
    (s) => hit(s.slug.replace(/-/g, ' ')) || hit(s.name) || (s.aliases || []).some(hit)
  );
  const matchedCategories = categories.filter(
    (c) => hit(c.name) || hit(c.slug.replace(/-/g, ' ')) || (c.keywords || []).some(hit)
  );

  return { matchedSkills, matchedCategories };
}

/**
 * Local intent extraction — the fallback path. Deterministic, no network, and
 * grounded in the database taxonomy.
 */
async function heuristicIntent(query, context = {}) {
  const tokens = tokenise(query);
  const { matchedSkills, matchedCategories } = await matchTaxonomy(query, tokens);
  const schedule = parseSchedule(query);
  const skillSlugs = matchedSkills.map((s) => s.slug);

  // Anything the taxonomy did not claim is still useful for the text index.
  const claimed = new Set(
    matchedSkills.flatMap((s) => [s.slug, s.name.toLowerCase(), ...(s.aliases || [])])
  );
  const keywords = tokens.filter((t) => !claimed.has(t)).slice(0, 15);

  const scope = parseCollegeScope(query);
  return {
    ...EMPTY_INTENT,
    rawQuery: String(query || '').slice(0, 500),
    serviceType: matchedCategories[0]?.name || matchedSkills[0]?.name || null,
    skills: skillSlugs,
    skillNames: matchedSkills.map((s) => s.name),
    categorySlugs: matchedCategories.map((c) => c.slug),
    keywords,
    budget: parseBudget(query),
    date: schedule.date,
    days: schedule.days,
    slots: schedule.slots,
    urgency: parseUrgency(query),
    mode: parseMode(query),
    location: { city: context.city || null, area: null, campus: null },
    collegeScope: scope,
    minRating: parseMinRating(query),
    verifiedOnly: /verified/.test(String(query || '').toLowerCase()),
    // Confidence reflects how much of the query we actually recognised.
    confidence: Math.min(0.75, 0.25 + skillSlugs.length * 0.15 + matchedCategories.length * 0.1),
    source: 'HEURISTIC',
  };
}

/**
 * Widen a skill list using curated adjacency, so "react" also reaches
 * "frontend" and "javascript" profiles. Returns slugs, original ones first.
 */
async function expandSkills(slugs = []) {
  const base = toStringArray(slugs, { lowercase: true, max: 12 });
  if (!base.length) return [];
  const rows = await Skill.find({ slug: { $in: base } })
    .select('slug relatedSkills')
    .populate('relatedSkills', 'slug')
    .lean();

  const related = rows.flatMap((r) => (r.relatedSkills || []).map((x) => x.slug)).filter(Boolean);
  return [...new Set([...base, ...related])].slice(0, 24);
}

/** Explicit UI filters always beat inferred ones. */
function applyExplicitFilters(intent, filters = {}) {
  const merged = { ...intent, budget: { ...intent.budget }, location: { ...intent.location } };

  if (filters.skills) {
    const explicit = toStringArray(filters.skills, { lowercase: true, max: 12 }).map(
      taxonomyService.slugify
    );
    if (explicit.length) merged.skills = explicit;
  }
  if (filters.category) merged.categorySlugs = [String(filters.category).toLowerCase()];
  if (filters.maxPrice !== undefined && filters.maxPrice !== '') {
    merged.budget.max = clamp(filters.maxPrice, 0, 10_000_000);
  }
  if (filters.minPrice !== undefined && filters.minPrice !== '') {
    merged.budget.min = clamp(filters.minPrice, 0, 10_000_000);
  }
  if (filters.minRating) merged.minRating = clamp(filters.minRating, 0, 5);
  if (filters.availableDays) {
    merged.days = toStringArray(filters.availableDays, { max: 7 })
      .map((d) => d.toUpperCase().slice(0, 3))
      .filter((d) => DAYS.includes(d));
  }
  if (filters.availableSlots) {
    merged.slots = toStringArray(filters.availableSlots, { max: 4 })
      .map((s) => s.toUpperCase())
      .filter((s) => TIME_SLOTS.includes(s));
  }
  if (filters.mode) merged.mode = pickEnum(filters.mode, ['ONSITE', 'REMOTE', 'HYBRID'], merged.mode);
  if (filters.city) merged.location.city = cleanText(filters.city, 80);
  if (filters.collegeScope) {
    merged.collegeScope = pickEnum(
      filters.collegeScope,
      ['SAME_COLLEGE', 'SAME_CITY', 'ANY'],
      merged.collegeScope
    );
  }
  if (String(filters.verifiedOnly) === 'true') merged.verifiedOnly = true;
  if (filters.college) merged.collegeId = String(filters.college);
  return merged;
}

module.exports = {
  EMPTY_INTENT,
  STOP_WORDS,
  normaliseIntent,
  heuristicIntent,
  applyExplicitFilters,
  expandSkills,
  tokenise,
  parseBudget,
  parseSchedule,
  parseUrgency,
  parseMode,
  parseCollegeScope,
  parseMinRating,
  parseDate,
  cleanText,
  clamp,
  loadVocabulary,
};

