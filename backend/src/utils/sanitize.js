'use strict';

const mongoose = require('mongoose');

/** Escape a user string so it can be safely used inside a RegExp. */
function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Build a case-insensitive "contains" regex from untrusted input. */
function containsRegex(str) {
  return new RegExp(escapeRegex(String(str).trim()), 'i');
}

/** True when the value is a well-formed ObjectId. */
function isObjectId(value) {
  return (
    mongoose.Types.ObjectId.isValid(value) &&
    String(new mongoose.Types.ObjectId(value)) === String(value)
  );
}

/** Convert to ObjectId or return null (never throws on bad input). */
function toObjectId(value) {
  return isObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : null;
}

/** Normalise a free-text list ("Java, React" or ["Java"]) into a clean array. */
function toStringArray(input, { lowercase = false, max = 50 } = {}) {
  let list = [];
  if (Array.isArray(input)) list = input;
  else if (typeof input === 'string') list = input.split(',');
  return [
    ...new Set(
      list
        .map((v) => String(v).trim())
        .filter(Boolean)
        .map((v) => (lowercase ? v.toLowerCase() : v))
    ),
  ].slice(0, max);
}

/**
 * Drop C0 control characters and DEL, keeping tab/newline/carriage-return so
 * multi-line bios and messages survive intact.
 */
function stripControlChars(value) {
  let out = '';
  for (const char of String(value)) {
    const code = char.codePointAt(0);
    const isControl = code < 32 || code === 127;
    const isAllowedWhitespace = code === 9 || code === 10 || code === 13;
    if (!isControl || isAllowedWhitespace) out += char;
  }
  return out;
}

/** Strip HTML tags and control characters from user-authored text. */
function stripTags(value = '') {
  return stripControlChars(String(value).replace(/<[^>]*>/g, '')).trim();
}

/** Remove `$`-prefixed and dotted keys from an object tree (NoSQL injection). */
function sanitizeObject(value) {
  if (Array.isArray(value)) return value.map(sanitizeObject);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = sanitizeObject(val);
    }
    return clean;
  }
  return value;
}

module.exports = {
  escapeRegex,
  containsRegex,
  isObjectId,
  toObjectId,
  toStringArray,
  stripTags,
  stripControlChars,
  sanitizeObject,
};
