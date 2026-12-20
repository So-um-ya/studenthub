'use strict';

/**
 * Tiny in-process TTL cache with an LRU-ish bound.
 *
 * Used for AI intent extraction and search results, where repeated identical
 * queries are common and the upstream call is expensive. Swap for Redis by
 * re-implementing this same four-method surface.
 */
class TTLCache {
  constructor({ ttlMs = 60_000, maxEntries = 500 } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency so hot keys survive eviction.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  /** Get-or-compute; concurrent callers share one in-flight promise. */
  async wrap(key, producer, ttlMs = this.ttlMs) {
    const hit = this.get(key);
    if (hit !== undefined) return hit;
    const promise = Promise.resolve()
      .then(producer)
      .catch((err) => {
        this.store.delete(key);
        throw err;
      });
    this.set(key, promise, ttlMs);
    return promise;
  }

  delete(key) {
    return this.store.delete(key);
  }

  /**
   * Drop every key under a namespace — used to invalidate one student's cached
   * dashboard after they act. Redis equivalent: SCAN + DEL, or a key tag.
   */
  deletePrefix(prefix) {
    let removed = 0;
    for (const key of [...this.store.keys()]) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    this.store.clear();
  }

  get size() {
    return this.store.size;
  }
}

module.exports = {
  TTLCache,
  /** 5 minutes — intent for an identical query is stable. */
  intentCache: new TTLCache({ ttlMs: 5 * 60_000, maxEntries: 400 }),
  /** 60 seconds — short enough that new workers appear quickly. */
  searchCache: new TTLCache({ ttlMs: 60_000, maxEntries: 300 }),
  /** 2 minutes — homepage recommendation blocks. */
  recommendationCache: new TTLCache({ ttlMs: 2 * 60_000, maxEntries: 300 }),
};
