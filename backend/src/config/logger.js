'use strict';

/**
 * Minimal levelled logger. Keeps stdout structured without pulling in a
 * heavyweight dependency; swap the `write` implementation for pino/winston
 * later without touching call sites.
 */
const LEVELS = { silent: 100, error: 40, warn: 30, info: 20, debug: 10 };

const configured = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info');
const threshold = LEVELS[configured] ?? LEVELS.info;

function write(level, args) {
  if (LEVELS[level] < threshold || threshold === LEVELS.silent) return;
  const stamp = new Date().toISOString();
  const line = args
    .map((a) => (typeof a === 'string' ? a : safeStringify(a)))
    .join(' ');
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  sink(`${stamp} ${level.toUpperCase().padEnd(5)} ${line}`);
}

function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

module.exports = {
  error: (...args) => write('error', args),
  warn: (...args) => write('warn', args),
  info: (...args) => write('info', args),
  debug: (...args) => write('debug', args),
  level: configured,
};
