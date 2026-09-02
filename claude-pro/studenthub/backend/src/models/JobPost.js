'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const embeddingSchema = require('./shared/embedding.schema');
const { locationSchema, attachmentSchema } = require('./shared/common.schema');
const {
  JOB_STATUS,
  COLLEGE_VISIBILITY,
  TIME_SLOTS,
  URGENCY,
} = require('../config/constants');

const jobPostSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    college: { type: Schema.Types.ObjectId, ref: 'College', index: true },

    title: { type: String, required: true, trim: true, minlength: 6, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 4000 },

    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    categorySlug: { type: String, lowercase: true, trim: true, index: true },

    requiredSkills: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
    skillSlugs: { type: [String], default: [], index: true },

    budget: {
      min: { type: Number, min: 0, default: 0 },
      max: { type: Number, min: 0, default: 0 },
      currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
      isNegotiable: { type: Boolean, default: true },
    },

    deadline: { type: Date, index: true },
    preferredDate: { type: Date },
    preferredTime: { type: String, enum: [...TIME_SLOTS, null], default: null },
    durationHours: { type: Number, min: 0, max: 500 },
    urgency: { type: String, enum: URGENCY, default: 'medium', index: true },

    location: { type: locationSchema, default: () => ({}) },
    collegeVisibility: {
      type: String,
      enum: Object.values(COLLEGE_VISIBILITY),
      default: COLLEGE_VISIBILITY.ALL_COLLEGES,
      index: true,
    },

    status: {
      type: String,
      enum: Object.values(JOB_STATUS),
      default: JOB_STATUS.OPEN,
      index: true,
    },

    attachments: { type: [attachmentSchema], default: [] },

    applicationCount: { type: Number, default: 0, min: 0 },
    viewCount: { type: Number, default: 0, min: 0 },
    acceptedApplication: { type: Schema.Types.ObjectId, ref: 'JobApplication', default: null },
    assignedWorker: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    linkedRequest: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', default: null },
    completedAt: { type: Date, default: null },

    moderation: {
      isFlagged: { type: Boolean, default: false, index: true },
      reportCount: { type: Number, default: 0, min: 0 },
      note: { type: String, trim: true, maxlength: 300 },
    },

    searchText: { type: String, default: '' },
    embedding: { type: embeddingSchema, default: () => ({}) },

    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

jobPostSchema.plugin(toJSON);

jobPostSchema.index(
  { searchText: 'text', title: 'text', description: 'text' },
  { weights: { title: 10, searchText: 6, description: 2 }, name: 'job_text' }
);
jobPostSchema.index({ status: 1, categorySlug: 1, createdAt: -1 });
jobPostSchema.index({ status: 1, skillSlugs: 1, 'budget.max': -1 });
jobPostSchema.index({ college: 1, status: 1, createdAt: -1 });
jobPostSchema.index({ owner: 1, status: 1, createdAt: -1 });

jobPostSchema.pre('save', function syncDerived(next) {
  if (this.isModified('requiredSkills')) {
    this.skillSlugs = [
      ...new Set(this.requiredSkills.map((s) => String(s).toLowerCase().trim()).filter(Boolean)),
    ];
  }
  if (
    this.isModified('title') ||
    this.isModified('description') ||
    this.isModified('requiredSkills')
  ) {
    this.searchText = [this.title, this.requiredSkills.join(' '), this.description]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 6000);
  }
  next();
});

module.exports = model('JobPost', jobPostSchema);
