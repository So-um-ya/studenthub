'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const { REQUEST_STATUS, PRICING_TYPES, TIME_SLOTS } = require('../config/constants');

/** Append-only audit trail of every state change on a request. */
const timelineEntrySchema = new Schema(
  {
    status: { type: String, enum: Object.values(REQUEST_STATUS), required: true },
    at: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const serviceRequestSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    worker: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    /** Exactly one origin: a published service, or an accepted job application. */
    service: { type: Schema.Types.ObjectId, ref: 'Service', default: null, index: true },
    job: { type: Schema.Types.ObjectId, ref: 'JobPost', default: null, index: true },
    application: { type: Schema.Types.ObjectId, ref: 'JobApplication', default: null },

    message: { type: String, trim: true, maxlength: 2000 },
    preferredDate: { type: Date },
    preferredTime: { type: String, enum: [...TIME_SLOTS, null], default: null },

    agreedPrice: {
      amount: { type: Number, required: true, min: 0, max: 1000000 },
      currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
      type: { type: String, enum: Object.values(PRICING_TYPES), default: PRICING_TYPES.FIXED },
      hours: { type: Number, min: 0, default: null },
    },

    status: {
      type: String,
      enum: Object.values(REQUEST_STATUS),
      default: REQUEST_STATUS.PENDING,
      index: true,
    },
    timeline: { type: [timelineEntrySchema], default: [] },

    payment: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },

    /** Set when the worker responds — feeds the response-rate statistic. */
    respondedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    /** Worker marks work delivered; customer then confirms. */
    deliveredAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, trim: true, maxlength: 500 },

    dispute: {
      isOpen: { type: Boolean, default: false, index: true },
      openedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      reason: { type: String, trim: true, maxlength: 1000 },
      openedAt: { type: Date, default: null },
      resolution: { type: String, trim: true, maxlength: 1000 },
      resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      resolvedAt: { type: Date, default: null },
    },

    reviewedByCustomer: { type: Boolean, default: false },
    reviewedByWorker: { type: Boolean, default: false },

    /** Provenance: did this request come from an AI search recommendation? */
    source: {
      type: String,
      enum: ['DIRECT', 'AI_SEARCH', 'BROWSE', 'JOB_APPLICATION', 'RECOMMENDATION'],
      default: 'DIRECT',
    },
    matchScore: { type: Number, min: 0, max: 100, default: null },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

serviceRequestSchema.plugin(toJSON);

serviceRequestSchema.index({ customer: 1, status: 1, createdAt: -1 });
serviceRequestSchema.index({ worker: 1, status: 1, createdAt: -1 });
serviceRequestSchema.index({ status: 1, createdAt: -1 });
serviceRequestSchema.index({ 'dispute.isOpen': 1, createdAt: -1 });

/** Record a status transition together with its audit entry. */
serviceRequestSchema.methods.transition = function transition(status, by, note) {
  this.status = status;
  this.timeline.push({ status, by, note, at: new Date() });
  return this;
};

module.exports = model('ServiceRequest', serviceRequestSchema);
