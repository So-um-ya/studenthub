'use strict';

const searchService = require('../services/searchService');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');

/**
 * AI search — the core feature (spec §7, §8, §21).
 *
 * `POST /api/search/ai` answers with `{ intent, results, meta }`, where every
 * result is a student who exists in MongoDB right now. The guarantee is
 * structural rather than a matter of prompt wording:
 *
 *   1. Node runs the Mongo queries and builds the candidate set.
 *   2. The AI service may only score, order and explain ids from that set.
 *   3. Node re-hydrates each returned id from the documents it already read and
 *      drops anything it cannot find (`validateAiResults`).
 *
 * So a model that invents "Rahul, 4.9★" produces an id that matches nothing and
 * is discarded before serialisation. When there is genuinely nobody suitable the
 * response says "No matching workers found" and carries concrete suggestions —
 * widen the budget, extend the radius, try a related skill — instead of filling
 * the page with plausible fiction.
 *
 * `meta.mode` reports how the answer was produced: `AI`, `FALLBACK_LEXICAL`
 * (Python service unreachable, local heuristics used) or `CACHE`. The UI shows
 * that honestly rather than implying a model ran when none did.
 */

/**
 * `req.user` is passed whole, not just the id: college, city and verification
 * status shape both the candidate query and the ranking, and signed-out
 * visitors still get a real, unpersonalised search.
 */
const aiSearch = asyncHandler(async (req, res) => {
  const { query, filters, limit, explain } = req.body;
  const result = await searchService.aiSearch(req.user, { query, filters, limit, explain });
  return ok(res, { intent: result.intent, results: result.results }, { meta: result.meta });
});

/**
 * Intent extraction alone. The search bar calls this to show what it understood
 * ("Java tutoring · tomorrow evening · under ₹500") before results land, and it
 * doubles as the endpoint that makes the parsing step inspectable instead of
 * magic.
 */
const parseQuery = asyncHandler(async (req, res) => {
  const { intent, degraded } = await searchService.resolveIntent(req.body.query, req.user);
  return ok(res, searchService.serialisableIntent(intent), {
    meta: { mode: degraded ? 'FALLBACK_HEURISTIC' : 'AI' },
  });
});

/**
 * Which result a student actually opened — the only honest measure of whether
 * the ranking worked. Recorded against the logged search, never used for
 * authorisation.
 */
const trackClick = asyncHandler(async (req, res) => {
  await searchService.trackClick(req.body.searchId, req.body.workerId, req.userId);
  return ok(res, { recorded: true });
});

/** This student's own recent searches, for the search bar's dropdown. */
const recentSearches = asyncHandler(async (req, res) =>
  ok(res, await searchService.recentSearches(req.userId, req.query.limit))
);

/**
 * Ranking configuration and AI health. Exposes the weights so the scoring is
 * auditable — deliberately no keys, endpoints or credentials.
 */
const status = asyncHandler(async (_req, res) => ok(res, searchService.status()));

module.exports = { aiSearch, parseQuery, trackClick, recentSearches, status };
