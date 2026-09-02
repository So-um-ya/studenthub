'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const { APPLICATION_STATUS } = require('../config/constants');

const jobApplicationSchema = new Schema(
  {
    job: { type: Schema.Types.ObjectId, ref: 'JobPost', required: true, index: true },
    applicant: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jobOwner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    coverLetter: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    proposedPrice: { type: Number, min: 0, max: 1000000 },
    currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
    availabilityNote: { type: String, trim: true, maxlength: 200 },

    /** Optional: the applicant can attach one of their published services. */
    service: { type: Schema.Types.ObjectId, ref: 'Service', default: null },

    status: {
      type: String,
      enum: Object.values(APPLICATION_STATUS),
      default: APPLICATION_STATUS.PENDING,
      index: true,
    },

    /** Set when the owner accepts and a request/contract is created. */
    request: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', default: null },
    decidedAt: { type: Date, default: null },
    ownerNote: { type: String, trim: true, maxlength: 500 },

    /** Populated when the application arrived via an AI recommendation. */
    matchScore: { type: Number, min: 0, max: 100, default: null },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

jobApplicationSchema.plugin(toJSON);

// A student may only apply once per job.
jobApplicationSchema.index({ job: 1, applicant: 1 }, { unique: true });
jobApplicationSchema.index({ applicant: 1, status: 1, createdAt: -1 });
jobApplicationSchema.index({ jobOwner: 1, status: 1, createdAt: -1 });

module.exports = model('JobApplication', jobApplicationSchema);
