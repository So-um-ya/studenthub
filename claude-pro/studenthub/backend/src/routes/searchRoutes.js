'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { searchLimiter } = require('../middleware/rateLimit');

/**
 * `/api/search` — the AI search bar (spec §7, §8, §21).
 *
 * Search is `POST` rather than `GET` because the payload is a sentence plus a
 * filter object, not a handful of query parameters — and because a natural
 * language query is the kind of thing that should not end up in proxy logs or
 * browser history by default.
 *
 * `optionalAuth` on purpose: a visitor who has not signed in still gets a real
 * search over real students. Being signed in adds personalisation (their college
 * ranks first) and logging, not access.
 *
 * `searchLimiter` runs after auth so it can key on the user id and fall back to
 * the IP only for anonymous callers. Each of these requests can cost an LLM call,
 * so the limit is about spend as much as abuse.
 */

const router = Router();

router.post('/ai', optionalAuth, searchLimiter, validate(v.search.aiSearch), c.search.aiSearch);
/** Intent only — powers the "here's what I understood" line under the bar. */
router.post('/parse', optionalAuth, searchLimiter, validate(v.search.parseQuery), c.search.parseQuery);
router.post('/click', optionalAuth, validate(v.search.trackClick), c.search.trackClick);

router.get('/recent', authenticate, validate(v.search.recentSearches), c.search.recentSearches);
/** Live ranking weights and AI health — auditable scoring, no credentials. */
router.get('/status', c.search.status);

module.exports = router;
