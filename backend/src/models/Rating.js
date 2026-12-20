'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

/**
 * Reputation rollup — one document per user.
 *
 * Reviews stay the immutable source of truth; this collection is the derived,
 * query-optimised projection that search and ranking read. Recomputed by
 * `reputationService.recompute()` after any event that can change it.
 */
const ratingSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },

    asWorker: {
      avgRating: { type: Number, default: 0, min: 0, max: 5 },
      reviewCount: { type: Number, default: 0, min: 0 },
      distribution: {
        1: { type: Number, default: 0 },
        2: { type: Number, default: 0 },
        3: { type: Number, default: 0 },
        4: { type: Number, default: 0 },
        5: { type: Number, default: 0 },
      },
      aspects: {
        quality: { type: Number, default: 0 },
        communication: { type: Number, default: 0 },
        punctuality: { type: Number, default: 0 },
        value: { type: Number, default: 0 },
      },
    },

    asCustomer: {
      avgRating: { type: Number, default: 0, min: 0, max: 5 },
      reviewCount: { type: Number, default: 0, min: 0 },
    },

    /** Composite 0–100 trust score used for tie-breaking, never for relevance. */
    trustScore: { type: Number, default: 0, min: 0, max: 100 },
    computedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

ratingSchema.plugin(toJSON);
ratingSchema.index({ 'asWorker.avgRating': -1, 'asWorker.reviewCount': -1 });
ratingSchema.index({ trustScore: -1 });

module.exports = model('Rating', ratingSchema);
