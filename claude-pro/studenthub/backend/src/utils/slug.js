'use strict';

/**
 * The one canonical way to turn a human-typed skill or name into a slug.
 *
 * This lives in `utils` rather than in a service because the model layer needs
 * it too: `StudentProfile.skillSlugs` is built from taxonomy slugs, while
 * `Service.skillSlugs` and `JobPost.skillSlugs` are built from free text the
 * student typed. If those two normalisations disagree, a profile tagged
 * `tailwind-css` and a service tagged `Tailwind CSS` stop matching each other —
 * and because the service-match dimension is 20% of the ranking weight, it
 * fails quietly rather than loudly.
 *
 * Models must not require services (`taxonomyService` requires the models), so
 * the shared implementation sits here and `taxonomyService` re-exports it.
 */
function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Slugify a list, dropping blanks and duplicates while keeping order. */
function slugifyAll(values = []) {
  const out = [];
  const seen = new Set();
  for (const value of values) {
    const slug = slugify(value);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

module.exports = { slugify, slugifyAll };
