'use strict';

const env = require('../config/env');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');

/**
 * HTTP client for the Python AI service.
 *
 * Design notes
 * ------------
 * - The AI service is treated as an untrusted, possibly-absent dependency.
 *   Every call has a timeout and a typed failure, and `searchService` degrades
 *   to lexical search when this client reports unavailable.
 * - Candidates are always sent *to* the AI service by the backend. The AI
 *   never queries MongoDB itself, which is what structurally guarantees it
 *   cannot invent workers (see §7 of the spec).
 */

const HEALTH_TTL_MS = 15_000;
let healthCache = { at: 0, ok: false, detail: null };

async function request(path, { method = 'POST', body, timeoutMs = env.ai.timeoutMs } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    const res = await fetch(`${env.ai.baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        // Shared-secret header: the AI service is internal-only.
        'x-service-token': env.ai.token,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    const json = text ? safeParse(text) : null;

    if (!res.ok) {
      const message = json?.detail || json?.message || `AI service responded ${res.status}`;
      throw new AiServiceError(message, res.status);
    }
    logger.debug(`AI ${path} ok in ${Date.now() - started}ms`);
    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AiServiceError(`AI service timed out after ${timeoutMs}ms`, 504);
    }
    if (err instanceof AiServiceError) throw err;
    throw new AiServiceError(`AI service unreachable: ${err.message}`, 503);
  } finally {
    clearTimeout(timer);
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

class AiServiceError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.isAiFailure = true;
  }
}

/** Cached liveness probe so a dead AI service does not slow every search. */
async function isAvailable({ force = false } = {}) {
  if (!force && Date.now() - healthCache.at < HEALTH_TTL_MS) return healthCache.ok;
  try {
    const detail = await request('/api/health', { method: 'GET', timeoutMs: 2500 });
    healthCache = { at: Date.now(), ok: true, detail };
    return true;
  } catch (err) {
    healthCache = { at: Date.now(), ok: false, detail: err.message };
    logger.warn(`AI service health check failed: ${err.message}`);
    return false;
  }
}

function lastHealth() {
  return healthCache;
}

/**
 * Turn a natural-language request into structured intent.
 * @param {string} query
 * @param {object} context caller's college/city etc. — used for "my college"
 */
async function extractIntent(query, context = {}) {
  const payload = await request('/api/intent', { body: { query, context } });
  return payload?.intent ?? null;
}

/**
 * Score + rank a candidate set. The AI service may only return ids that were
 * supplied in `candidates`; the backend re-verifies this on the way out.
 */
async function rankCandidates({ query, intent, candidates, weights, limit, explain = true }) {
  const payload = await request('/api/search/rank', {
    body: { query, intent, candidates, weights, limit, explain },
  });
  return payload ?? { results: [] };
}

/** Batch-embed texts (used by the embedding sync job and by seeding). */
async function embed(texts = []) {
  if (!texts.length) return { vectors: [], model: null, dim: 0 };
  const payload = await request('/api/embed', { body: { texts } });
  return payload ?? { vectors: [], model: null, dim: 0 };
}

/** Moderation / academic-integrity classification for listings (spec §32). */
async function screenContent({ title, description, kind }) {
  return request('/api/moderate', { body: { title, description, kind } });
}

/** Wrap an AI failure in a user-safe ApiError when the caller cannot degrade. */
function toApiError(err) {
  if (err?.isAiFailure) {
    return ApiError.serviceUnavailable(
      'AI search is temporarily unavailable. Showing standard results instead.'
    );
  }
  return err;
}

module.exports = {
  isAvailable,
  lastHealth,
  extractIntent,
  rankCandidates,
  embed,
  screenContent,
  AiServiceError,
  toApiError,
};
