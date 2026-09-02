'use strict';

/**
 * Ranking configuration for worker matching.
 *
 * Weights are intentionally data-driven so they can be tuned (or A/B tested)
 * without touching the ranking algorithm. They are normalised at load time,
 * so they do not have to sum to exactly 1.
 *
 * Relevance (semantic + service match) is deliberately the dominant factor:
 * a five-star worker who cannot do the job must never outrank a capable one.
 */
const RAW_WEIGHTS = {
  semanticMatch: 0.35,
  serviceMatch: 0.2,
  availability: 0.15,
  rating: 0.1,
  completedJobs: 0.05,
  priceMatch: 0.05,
  responseRate: 0.05,
  completionRate: 0.05,
};

function normalise(weights) {
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0) || 1;
  // Rounded because these weights are shown to admins: "35%" reads as a decision,
  // "34.99999999%" reads as a bug.
  return Object.fromEntries(
    Object.entries(weights).map(([k, v]) => [k, Math.round((v / total) * 1e6) / 1e6])
  );
}

const rankingConfig = {
  weights: normalise(RAW_WEIGHTS),

  /**
   * Minimum relevance a candidate must reach to be shown at all. Prevents
   * "popular but irrelevant" profiles leaking into results.
   */
  minRelevance: 0.12,

  /** Multiplicative boosts applied after the weighted score. */
  boosts: {
    sameCollege: 1.12,
    sameCity: 1.05,
    verified: 1.06,
    newcomerFairness: 1.03, // small lift so brand-new students are discoverable
  },

  /** Soft penalties (never hard filters) for weak signals. */
  penalties: {
    unverified: 0.94,
    noReviews: 0.97,
    overBudget: 0.85,
  },

  /** Diminishing-returns normalisers. */
  scales: {
    completedJobsSaturation: 25, // jobs at which the "experience" signal maxes out
    ratingFloor: 3.0, // ratings below this contribute nothing
  },

  defaults: {
    limit: 12,
    maxLimit: 50,
    candidatePoolSize: 200,
  },

  /** Allow env-driven overrides, e.g. RANKING_WEIGHT_RATING=0.2 */
  applyOverrides(source = process.env) {
    const overrides = {};
    for (const key of Object.keys(RAW_WEIGHTS)) {
      const envKey = `RANKING_WEIGHT_${key.replace(/([A-Z])/g, '_$1').toUpperCase()}`;
      const value = Number(source[envKey]);
      if (Number.isFinite(value) && value >= 0) overrides[key] = value;
    }
    if (Object.keys(overrides).length) {
      this.weights = normalise({ ...RAW_WEIGHTS, ...overrides });
    }
    return this.weights;
  },
};

rankingConfig.applyOverrides();

module.exports = rankingConfig;
