'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const embeddingSchema = require('./shared/embedding.schema');
const {
  availabilitySchema,
  locationSchema,
  portfolioItemSchema,
} = require('./shared/common.schema');
const { PRICING_TYPES, SERVICE_STATUS, COLLEGE_VISIBILITY } = require('../config/constants');

const serviceSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    college: { type: Schema.Types.ObjectId, ref: 'College', index: true },

    title: { type: String, required: true, trim: true, minlength: 6, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 30, maxlength: 4000 },

    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    categorySlug: { type: String, lowercase: true, trim: true, index: true },

    skills: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
    skillSlugs: { type: [String], default: [], index: true },

    price: {
      amount: { type: Number, required: true, min: 0, max: 1000000 },
      currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
      type: {
        type: String,
        enum: Object.values(PRICING_TYPES),
        default: PRICING_TYPES.FIXED,
        index: true,
      },
      /** For HOURLY services: minimum billable hours. */
      minHours: { type: Number, min: 0, default: 1 },
    },

    estimatedCompletion: {
      value: { type: Number, min: 0, default: 1 },
      unit: { type: String, enum: ['HOURS', 'DAYS', 'WEEKS'], default: 'DAYS' },
    },

    availability: { type: availabilitySchema, default: () => ({}) },
    location: { type: locationSchema, default: () => ({}) },

    collegeVisibility: {
      type: String,
      enum: Object.values(COLLEGE_VISIBILITY),
      default: COLLEGE_VISIBILITY.ALL_COLLEGES,
      index: true,
    },

    portfolio: { type: [portfolioItemSchema], default: [] },
    coverImageUrl: { type: String, trim: true, maxlength: 500 },

    status: {
      type: String,
      enum: Object.values(SERVICE_STATUS),
      default: SERVICE_STATUS.ACTIVE,
      index: true,
    },

    stats: {
      views: { type: Number, default: 0, min: 0 },
      requests: { type: Number, default: 0, min: 0 },
      completed: { type: Number, default: 0, min: 0 },
      avgRating: { type: Number, default: 0, min: 0, max: 5 },
      reviewCount: { type: Number, default: 0, min: 0 },
    },

    moderation: {
      isFlagged: { type: Boolean, default: false, index: true },
      reportCount: { type: Number, default: 0, min: 0 },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      note: { type: String, trim: true, maxlength: 300 },
    },

    searchText: { type: String, default: '' },
    embedding: { type: embeddingSchema, default: () => ({}) },

    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

serviceSchema.plugin(toJSON);

serviceSchema.index(
  { searchText: 'text', title: 'text', description: 'text' },
  { weights: { title: 10, searchText: 6, description: 2 }, name: 'service_text' }
);
serviceSchema.index({ status: 1, categorySlug: 1, 'price.amount': 1 });
serviceSchema.index({ status: 1, skillSlugs: 1, 'stats.avgRating': -1 });
serviceSchema.index({ college: 1, status: 1, createdAt: -1 });
serviceSchema.index({ owner: 1, status: 1 });
serviceSchema.index({ 'stats.requests': -1, createdAt: -1 });

serviceSchema.pre('save', function syncDerived(next) {
  if (this.isModified('skills')) {
    this.skillSlugs = [
      ...new Set(this.skills.map((s) => String(s).toLowerCase().trim()).filter(Boolean)),
    ];
  }
  if (this.isModified('title') || this.isModified('description') || this.isModified('skills')) {
    this.searchText = [this.title, this.skills.join(' '), this.description]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 6000);
  }
  next();
});

module.exports = model('Service', serviceSchema);
