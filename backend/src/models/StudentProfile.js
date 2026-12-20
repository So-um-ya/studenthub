'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const embeddingSchema = require('./shared/embedding.schema');
const {
  availabilitySchema,
  locationSchema,
  portfolioItemSchema,
} = require('./shared/common.schema');

const profileSkillSchema = new Schema(
  {
    skill: { type: Schema.Types.ObjectId, ref: 'Skill' },
    /** Denormalised name so search results never need a second lookup. */
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    level: {
      type: String,
      enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'],
      default: 'INTERMEDIATE',
    },
    yearsExperience: { type: Number, min: 0, max: 20, default: 0 },
    /** Set once a completed job in this skill has been reviewed 4★+. */
    endorsedJobs: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const studentProfileSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    college: { type: Schema.Types.ObjectId, ref: 'College', index: true },

    headline: { type: String, trim: true, maxlength: 120 },
    bio: { type: String, trim: true, maxlength: 1500 },

    skills: { type: [profileSkillSchema], default: [] },
    /** Flat, lower-cased slugs — the field metadata filters actually query. */
    skillSlugs: { type: [String], default: [], index: true },
    categories: { type: [{ type: Schema.Types.ObjectId, ref: 'Category' }], default: [] },

    portfolio: { type: [portfolioItemSchema], default: [] },
    availability: { type: availabilitySchema, default: () => ({}) },
    location: { type: locationSchema, default: () => ({}) },

    rateRange: {
      min: { type: Number, min: 0, default: 0 },
      max: { type: Number, min: 0, default: 0 },
      currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
    },

    languages: { type: [String], default: ['English'] },
    links: {
      github: { type: String, trim: true, maxlength: 300 },
      linkedin: { type: String, trim: true, maxlength: 300 },
      website: { type: String, trim: true, maxlength: 300 },
      behance: { type: String, trim: true, maxlength: 300 },
    },

    isOpenToWork: { type: Boolean, default: true, index: true },

    /**
     * Reputation snapshot, recomputed by reputationService whenever a review,
     * request or message settles. Denormalised because every search result
     * needs it and recomputing per query would not scale.
     */
    stats: {
      avgRating: { type: Number, default: 0, min: 0, max: 5 },
      reviewCount: { type: Number, default: 0, min: 0 },
      completedJobs: { type: Number, default: 0, min: 0 },
      cancelledJobs: { type: Number, default: 0, min: 0 },
      totalRequests: { type: Number, default: 0, min: 0 },
      acceptedRequests: { type: Number, default: 0, min: 0 },
      completionRate: { type: Number, default: 0, min: 0, max: 100 },
      responseRate: { type: Number, default: 0, min: 0, max: 100 },
      avgResponseMinutes: { type: Number, default: 0, min: 0 },
      repeatCustomers: { type: Number, default: 0, min: 0 },
      profileViews: { type: Number, default: 0, min: 0 },
    },

    /** Concatenated searchable text (skills + headline + bio + service titles). */
    searchText: { type: String, default: '' },
    embedding: { type: embeddingSchema, default: () => ({}) },

    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

studentProfileSchema.plugin(toJSON);

// One text index per collection: weight skills highest, bio lowest.
studentProfileSchema.index(
  { searchText: 'text', headline: 'text', bio: 'text' },
  { weights: { searchText: 10, headline: 5, bio: 1 }, name: 'profile_text' }
);
studentProfileSchema.index({ skillSlugs: 1, isOpenToWork: 1, 'stats.avgRating': -1 });
studentProfileSchema.index({ college: 1, isOpenToWork: 1 });
studentProfileSchema.index({ 'availability.days': 1, 'availability.slots': 1 });
studentProfileSchema.index({ 'stats.avgRating': -1, 'stats.completedJobs': -1 });
studentProfileSchema.index({ 'rateRange.min': 1, 'rateRange.max': 1 });

/** Keep the flat slug array and search text in sync with the skill list. */
studentProfileSchema.pre('save', function syncDerived(next) {
  if (this.isModified('skills')) {
    this.skillSlugs = [...new Set(this.skills.map((s) => s.slug).filter(Boolean))];
  }
  if (this.isModified('skills') || this.isModified('headline') || this.isModified('bio')) {
    this.searchText = [
      this.headline || '',
      this.skills.map((s) => s.name).join(' '),
      this.skills.map((s) => s.level).join(' '),
      this.bio || '',
    ]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000);
  }
  next();
});

module.exports = model('StudentProfile', studentProfileSchema);
