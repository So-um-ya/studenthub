'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

/**
 * Every AI search is logged: it powers "recently searched", personalised
 * recommendations, and gives us the data to evaluate ranking quality.
 * Rows expire after 180 days.
 */
const searchLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    rawQuery: { type: String, required: true, trim: true, maxlength: 500 },

    /** Structured intent returned by the AI service. */
    intent: { type: Schema.Types.Mixed, default: {} },
    filters: { type: Schema.Types.Mixed, default: {} },

    resultCount: { type: Number, default: 0, min: 0 },
    candidateCount: { type: Number, default: 0, min: 0 },
    tookMs: { type: Number, default: 0, min: 0 },
    /** Which path answered: full AI, degraded lexical fallback, or cache. */
    mode: {
      type: String,
      enum: ['AI', 'FALLBACK_LEXICAL', 'CACHE'],
      default: 'AI',
      index: true,
    },

    /** Click-through data — the ground truth for tuning ranking weights. */
    clickedWorkers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    convertedRequest: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', default: null },
  },
  { timestamps: true }
);

searchLogSchema.plugin(toJSON);
searchLogSchema.index({ user: 1, createdAt: -1 });
searchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 });

module.exports = model('SearchLog', searchLogSchema);
