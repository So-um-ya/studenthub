'use strict';

const { DAYS, TIME_SLOTS } = require('../config/constants');

const SLOT_RANGES = {
  MORNING: [6, 12],
  AFTERNOON: [12, 17],
  EVENING: [17, 22],
  NIGHT: [22, 30], // wraps past midnight
};

/** Map an "HH:mm" string to a slot name. */
function timeToSlot(hhmm) {
  const [h] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h)) return null;
  for (const [slot, [start, end]] of Object.entries(SLOT_RANGES)) {
    const hour = h < 6 ? h + 24 : h;
    if (hour >= start && hour < end) return slot;
  }
  return null;
}

/** Resolve a relative phrase ("tomorrow", "this weekend") into a Date. */
function resolveRelativeDate(phrase, now = new Date()) {
  if (!phrase) return null;
  const text = String(phrase).toLowerCase().trim();
  const base = new Date(now);
  base.setHours(12, 0, 0, 0);

  const addDays = (d) => {
    const next = new Date(base);
    next.setDate(next.getDate() + d);
    return next;
  };

  if (/^today|tonight$/.test(text)) return base;
  if (text === 'tomorrow') return addDays(1);
  if (text === 'day after tomorrow') return addDays(2);
  if (/next week/.test(text)) return addDays(7);

  // "this weekend" / "weekend" → upcoming Saturday
  if (/weekend/.test(text)) {
    const day = base.getDay();
    return addDays((6 - day + 7) % 7 || 7);
  }

  // Named weekdays: "saturday", "next monday"
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const idx = names.findIndex((n) => text.includes(n));
  if (idx >= 0) {
    const delta = (idx - base.getDay() + 7) % 7 || 7;
    return addDays(/next/.test(text) && delta < 7 ? delta + 7 : delta);
  }

  const parsed = new Date(phrase);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Extract the day-of-week code (MON, TUE…) for a date. */
function dayCode(date) {
  return DAYS[new Date(date).getDay()];
}

/** Derive a time slot from a phrase such as "evening" or "tomorrow evening". */
function slotFromPhrase(phrase) {
  const text = String(phrase || '').toLowerCase();
  if (/tonight|night|late/.test(text)) return 'NIGHT';
  if (/evening|after 6|6 ?pm|7 ?pm|8 ?pm/.test(text)) return 'EVENING';
  if (/afternoon|noon|lunch/.test(text)) return 'AFTERNOON';
  if (/morning|early|before 12/.test(text)) return 'MORNING';
  return null;
}

/** Guard for slot values coming from clients. */
function isSlot(value) {
  return TIME_SLOTS.includes(value);
}

module.exports = { timeToSlot, resolveRelativeDate, dayCode, slotFromPhrase, isSlot, SLOT_RANGES };
