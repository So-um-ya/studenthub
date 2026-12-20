'use strict';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Normalise page/limit query params into safe skip/limit values.
 * @param {object} query express req.query
 * @param {object} [opts]
 * @returns {{page:number, limit:number, skip:number}}
 */
function getPagination(query = {}, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const requested = Number.parseInt(query.limit, 10) || defaultLimit;
  const limit = Math.min(Math.max(1, requested), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Translate a `sort` query string ("-rating,createdAt") into a Mongoose sort
 * object, restricted to an allow-list to keep indexes effective.
 */
function getSort(sortParam, allowed = [], fallback = { createdAt: -1 }) {
  if (!sortParam || typeof sortParam !== 'string') return fallback;
  const spec = {};
  for (const raw of sortParam.split(',')) {
    const desc = raw.startsWith('-');
    const field = desc ? raw.slice(1).trim() : raw.trim();
    if (field && allowed.includes(field)) spec[field] = desc ? -1 : 1;
  }
  return Object.keys(spec).length ? spec : fallback;
}

module.exports = { getPagination, getSort, DEFAULT_LIMIT, MAX_LIMIT };
