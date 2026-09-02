'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

/** Lightweight "recently viewed" trail feeding the recommendation engine. */
const viewEventSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: ['SERVICE', 'PROFILE', 'JOB'], required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    /** Denormalised so "recently viewed" renders without extra joins. */
    categorySlug: { type: String, lowercase: true, trim: true, default: null },
    viewedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

viewEventSchema.plugin(toJSON);

viewEventSchema.index({ user: 1, viewedAt: -1 });
viewEventSchema.index({ user: 1, targetType: 1, targetId: 1 }, { unique: true });
viewEventSchema.index({ viewedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

module.exports = model('ViewEvent', viewEventSchema);
