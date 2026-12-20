'use strict';

const { Schema } = require('mongoose');
const { DAYS, TIME_SLOTS } = require('../../config/constants');

/**
 * Weekly availability. Deliberately coarse (day + slot) rather than a full
 * calendar: it is enough for matching, cheap to index, and easy for students
 * to keep accurate.
 */
const availabilitySchema = new Schema(
  {
    days: { type: [{ type: String, enum: DAYS }], default: [] },
    slots: { type: [{ type: String, enum: TIME_SLOTS }], default: [] },
    /** Free-text nuance shown on the profile, e.g. "Weekdays 6–10 PM". */
    note: { type: String, trim: true, maxlength: 160 },
    timezone: { type: String, trim: true, default: 'Asia/Kolkata' },
    /** Temporarily unavailable without deleting the schedule. */
    pausedUntil: { type: Date, default: null },
  },
  { _id: false }
);

/**
 * Approximate location only — campus/city/area. Street addresses are never
 * collected or stored (see spec §25).
 */
const locationSchema = new Schema(
  {
    campus: { type: String, trim: true, maxlength: 120 },
    area: { type: String, trim: true, maxlength: 120 },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    country: { type: String, trim: true, maxlength: 80, default: 'India' },
    /** ONLINE work needs no physical presence. */
    mode: { type: String, enum: ['ONSITE', 'REMOTE', 'HYBRID'], default: 'HYBRID' },
  },
  { _id: false }
);

const moneySchema = new Schema(
  {
    amount: { type: Number, min: 0, default: 0 },
    currency: { type: String, trim: true, uppercase: true, default: 'INR', maxlength: 3 },
  },
  { _id: false }
);

const portfolioItemSchema = new Schema(
  {
    title: { type: String, trim: true, required: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 600 },
    url: { type: String, trim: true, maxlength: 500 },
    imageUrl: { type: String, trim: true, maxlength: 500 },
    tags: { type: [String], default: [] },
  },
  { _id: true, timestamps: false }
);

const attachmentSchema = new Schema(
  {
    url: { type: String, trim: true, required: true, maxlength: 500 },
    name: { type: String, trim: true, maxlength: 200 },
    mimeType: { type: String, trim: true, maxlength: 120 },
    size: { type: Number, min: 0 },
  },
  { _id: false }
);

module.exports = {
  availabilitySchema,
  locationSchema,
  moneySchema,
  portfolioItemSchema,
  attachmentSchema,
};
