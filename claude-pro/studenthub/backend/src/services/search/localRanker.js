'use strict';

const rankingConfig = require('../../config/ranking');

/**
 * Deterministic ranking engine.
 *
 * This implements the weight model from the spec (§14) in plain JavaScript with
 * no network calls. It serves two purposes:
 *
 *   1. It is the fallback ranker when the Python AI service is unavailable, so
 *      natural-language search still returns sensibly ordered real workers.
 *   2. It always computes the score *breakdown* shown in the UI, even when the
 *      AI produced the ordering — every number a student sees is therefore
 *      derived from MongoDB documents, not from model output.
 *
 * Relevance (semantic + service match = 55% of the weight) dominates by design:
 * a five-star worker who lacks the skill must never outrank a capable one.
 */

const LEVEL_WEIGHT = { BEGINNER: 0.55, INTERMEDIATE: 0.75, ADVANCED: 0.9, EXPERT: 1 };

const DAY_LABELS = {
  SUN: 'Sunday',
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
};

const clamp01 = (n) => Math.min(1, Math.max(0, Number(n) || 0));

/** Skill, keyword and category overlap → 0..1. */
function semanticScore(candidate, intent, skillSlugs = []) {
  const wanted = new Set(skillSlugs.length ? skillSlugs : intent.skills || []);
  const primary = new Set(intent.skills || []);
  const skills = candidate.skills || [];

  let skillScore = 0;
  if (wanted.size && skills.length) {
    let best = 0;
    let matched = 0;
    for (const skill of skills) {
      if (!wanted.has(skill.slug)) continue;
      matched += 1;
      // A directly requested skill counts fully; an adjacent one counts less.
      const proximity = primary.has(skill.slug) ? 1 : 0.6;
      const depth = LEVEL_WEIGHT[skill.level] || 0.75;
      const endorsement = Math.min(0.15, (skill.endorsedJobs || 0) * 0.03);
      best = Math.max(best, proximity * depth + endorsement);
    }
    // Coverage matters as well as depth: 2 of 2 requested skills beats 1 of 2.
    const coverage = Math.min(1, matched / Math.max(1, primary.size || wanted.size));
    skillScore = clamp01(best * (0.7 + 0.3 * coverage));
  }

  // Free-text overlap catches phrasing the taxonomy does not cover yet.
  const haystack = [
    candidate.headline || '',
    candidate.bioSnippet || '',
    (candidate.skills || []).map((s) => s.name).join(' '),
    (candidate.services || []).map((s) => s.title).join(' '),
  ]
    .join(' ')
    .toLowerCase();
  const keywords = [...(intent.keywords || []), ...(intent.skillNames || []).map((n) => n.toLowerCase())];
  const hits = keywords.filter((k) => k && haystack.includes(String(k).toLowerCase())).length;
  const keywordScore = keywords.length ? clamp01(hits / keywords.length) : 0;

  const categoryScore =
    intent.categorySlugs?.length && candidate.categories?.length
      ? clamp01(
          candidate.categories.filter((c) => intent.categorySlugs.includes(c)).length /
            intent.categorySlugs.length
        )
      : 0;

  // Nothing to match on at all (bare browse): stay neutral rather than zero.
  if (!wanted.size && !keywords.length && !intent.categorySlugs?.length) return 0.5;

  return clamp01(skillScore * 0.6 + keywordScore * 0.25 + categoryScore * 0.15);
}

/** Does the worker publish a service that fits the request? */
function serviceScore(candidate, intent, skillSlugs = []) {
  const services = candidate.services || [];
  if (!services.length) return 0;
  const wanted = new Set(skillSlugs.length ? skillSlugs : intent.skills || []);
  const type = String(intent.serviceType || '').toLowerCase();

  let best = 0;
  for (const service of services) {
    let score = 0.25; // publishing a service at all is a positive signal
    let fits = false;
    if (intent.categorySlugs?.includes(service.categorySlug)) {
      score += 0.35;
      fits = true;
    }
    if ((service.skillSlugs || []).some((s) => wanted.has(s))) {
      score += 0.3;
      fits = true;
    }
    if (type && String(service.title).toLowerCase().includes(type)) {
      score += 0.2;
      fits = true;
    }
    // Track record only counts as evidence when the service itself is relevant:
    // 90 completed dance jobs say nothing about building a website.
    if (fits && service.completed > 0) score += 0.1;
    best = Math.max(best, clamp01(score));
  }
  return best;
}

/** Day/slot overlap. Neutral (not punitive) when no time was requested. */
function availabilityScore(candidate, intent) {
  const days = intent.days || [];
  const slots = intent.slots || [];
  if (!days.length && !slots.length) return 0.6;

  const has = candidate.availability || { days: [], slots: [] };
  const dayHit = days.length ? days.some((d) => (has.days || []).includes(d)) : null;
  const slotHit = slots.length ? slots.some((s) => (has.slots || []).includes(s)) : null;

  if (dayHit === null) return slotHit ? 1 : 0.2;
  if (slotHit === null) return dayHit ? 1 : 0.2;
  if (dayHit && slotHit) return 1;
  if (dayHit || slotHit) return 0.55;
  return 0.15;
}

/** Budget fit, with a soft decay rather than a cliff. */
function priceScore(candidate, intent) {
  const max = intent.budget?.max;
  const min = intent.budget?.min;
  const floor = Number(candidate.rateRange?.min) || 0;
  if (!max) return 0.6;
  if (!floor) return 0.7; // negotiable / unset rate
  if (floor <= max) {
    if (min && floor < min) return 0.85; // cheaper than expected is still fine
    return 1;
  }
  const overshoot = (floor - max) / max;
  return clamp01(1 - overshoot * 1.5);
}

/** Every signal for one candidate, each normalised to 0..1. */
function breakdownFor(candidate, intent, skillSlugs = []) {
  const stats = candidate.stats || {};
  const { ratingFloor, completedJobsSaturation } = rankingConfig.scales;
  const rating = stats.reviewCount
    ? clamp01((stats.avgRating - ratingFloor) / (5 - ratingFloor))
    : 0;

  return {
    semanticMatch: semanticScore(candidate, intent, skillSlugs),
    serviceMatch: serviceScore(candidate, intent, skillSlugs),
    availability: availabilityScore(candidate, intent),
    rating,
    completedJobs: clamp01((stats.completedJobs || 0) / completedJobsSaturation),
    priceMatch: priceScore(candidate, intent),
    responseRate: clamp01((stats.responseRate || 0) / 100),
    completionRate: clamp01((stats.completionRate || 0) / 100),
  };
}

/** Weighted sum, then multiplicative boosts and soft penalties. */
function scoreCandidate(candidate, intent, { skillSlugs = [], weights = rankingConfig.weights } = {}) {
  const breakdown = breakdownFor(candidate, intent, skillSlugs);
  let score = Object.entries(weights).reduce(
    (sum, [key, weight]) => sum + weight * (breakdown[key] ?? 0),
    0
  );

  const { boosts, penalties } = rankingConfig;
  const applied = [];
  if (candidate.sameCollege) {
    score *= boosts.sameCollege;
    applied.push('sameCollege');
  }
  if (candidate.isVerified) score *= boosts.verified;
  else score *= penalties.unverified;
  if (!candidate.stats?.reviewCount) {
    score *= penalties.noReviews;
    // Small fairness lift so a brand-new capable student is still discoverable.
    if (breakdown.semanticMatch > 0.5) score *= boosts.newcomerFairness;
  }
  if (breakdown.priceMatch < 0.5) score *= penalties.overBudget;

  // Relevance is the gate: popular-but-irrelevant profiles are dropped.
  const relevance = breakdown.semanticMatch * 0.65 + breakdown.serviceMatch * 0.35;
  return { score: clamp01(score), breakdown, relevance, boostsApplied: applied };
}

const money = (amount, currency = 'INR') =>
  `${currency === 'INR' ? '₹' : `${currency} `}${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;

/**
 * Grounded explanations. Every bullet restates a fact already present on the
 * candidate document — nothing here is generated or inferred beyond arithmetic.
 */
function reasonsFor(candidate, intent, breakdown, { skillSlugs = [] } = {}) {
  const reasons = [];
  const wanted = new Set(skillSlugs.length ? skillSlugs : intent.skills || []);

  const matchedSkills = (candidate.skills || [])
    .filter((s) => wanted.has(s.slug))
    .sort((a, b) => (LEVEL_WEIGHT[b.level] || 0) - (LEVEL_WEIGHT[a.level] || 0));
  if (matchedSkills.length) {
    const top = matchedSkills[0];
    const level = top.level.charAt(0) + top.level.slice(1).toLowerCase();
    const extra = matchedSkills.length > 1 ? ` +${matchedSkills.length - 1} more` : '';
    reasons.push(
      `${level} ${top.name}${top.yearsExperience ? ` · ${top.yearsExperience}y` : ''}${extra}`
    );
  } else if (breakdown.semanticMatch >= 0.5 && candidate.headline) {
    reasons.push(candidate.headline.slice(0, 70));
  }

  if ((intent.days?.length || intent.slots?.length) && breakdown.availability >= 0.55) {
    const day = (intent.days || []).find((d) => (candidate.availability?.days || []).includes(d));
    const slot = (intent.slots || []).find((s) => (candidate.availability?.slots || []).includes(s));
    const when = [DAY_LABELS[day], slot?.toLowerCase()].filter(Boolean).join(' ');
    if (when) reasons.push(`Available ${when}`);
  }

  const completed = candidate.stats?.completedJobs || 0;
  if (completed >= 3) reasons.push(`${completed} jobs completed`);

  if (candidate.stats?.reviewCount) {
    reasons.push(`${candidate.stats.avgRating.toFixed(1)}★ from ${candidate.stats.reviewCount} reviews`);
  }

  const floor = candidate.rateRange?.min;
  if (intent.budget?.max && floor && floor <= intent.budget.max) {
    reasons.push(`From ${money(floor, candidate.rateRange.currency)} — within your budget`);
  }

  if (candidate.sameCollege) reasons.push('Same college');
  const mins = candidate.stats?.avgResponseMinutes;
  if (mins && mins <= 240) {
    reasons.push(mins < 60 ? `Usually replies in ${mins} min` : `Usually replies in ~${Math.round(mins / 60)}h`);
  }
  if (candidate.isVerified && reasons.length < 4) reasons.push('Verified student');

  return reasons.slice(0, 5);
}

/**
 * Rank a candidate list locally.
 * @returns {{workerId: string, score: number, reasons: string[], breakdown: object}[]}
 */
function rank(candidates = [], intent, { skillSlugs = [], limit = 12, weights } = {}) {
  const scored = candidates.map((candidate) => {
    const { score, breakdown, relevance } = scoreCandidate(candidate, intent, { skillSlugs, weights });
    return {
      workerId: candidate.workerId,
      score: Math.round(score * 1000) / 1000,
      relevance,
      breakdown,
      reasons: reasonsFor(candidate, intent, breakdown, { skillSlugs }),
    };
  });

  const relevant = scored.filter((row) => row.relevance >= rankingConfig.minRelevance);
  // If the gate empties the page, keep the best few rather than showing nothing.
  const pool = relevant.length ? relevant : scored.sort((a, b) => b.relevance - a.relevance).slice(0, 5);
  return pool.sort((a, b) => b.score - a.score).slice(0, limit);
}

module.exports = {
  LEVEL_WEIGHT,
  DAY_LABELS,
  clamp01,
  semanticScore,
  serviceScore,
  availabilityScore,
  priceScore,
  breakdownFor,
  scoreCandidate,
  reasonsFor,
  rank,
  money,
};

