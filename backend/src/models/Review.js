'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

const reviewSchema = new Schema(
  {
    request: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', required: true, index: true },
    reviewer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reviewee: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    service: { type: Schema.Types.ObjectId, ref: 'Service', default: null, index: true },
    job: { type: Schema.Types.ObjectId, ref: 'JobPost', default: null },

    /** Which side of the transaction is being reviewed. */
    direction: {
      type: String,
      enum: ['CUSTOMER_TO_WORKER', 'WORKER_TO_CUSTOMER'],
      required: true,
      index: true,
    },

    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1500 },

    /** Optional breakdown; averaged into the profile's aspect scores. */
    aspects: {
      quality: { type: Number, min: 1, max: 5, default: null },
      communication: { type: Number, min: 1, max: 5, default: null },
      punctuality: { type: Number, min: 1, max: 5, default: null },
      value: { type: Number, min: 1, max: 5, default: null },
    },

    /** Skills the reviewer confirmed — feeds skill endorsement counts. */
    endorsedSkills: { type: [{ type: String, lowercase: true, trim: true }], default: [] },

    isVisible: { type: Boolean, default: true, index: true },
    moderation: {
      isFlagged: { type: Boolean, default: false, index: true },
      reportCount: { type: Number, default: 0, min: 0 },
      removedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      note: { type: String, trim: true, maxlength: 300 },
    },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

reviewSchema.plugin(toJSON);

// One review per reviewer per request — prevents rating inflation.
reviewSchema.index({ request: 1, reviewer: 1 }, { unique: true });
reviewSchema.index({ reviewee: 1, isVisible: 1, createdAt: -1 });
reviewSchema.index({ service: 1, isVisible: 1, createdAt: -1 });
reviewSchema.index({ rating: -1, createdAt: -1 });

module.exports = model('Review', reviewSchema);
