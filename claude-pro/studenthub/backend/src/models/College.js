'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

const collegeSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    shortName: { type: String, trim: true, maxlength: 40 },
    city: { type: String, required: true, trim: true },
    state: { type: String, trim: true },
    country: { type: String, trim: true, default: 'India' },

    /**
     * Domains accepted as proof of enrolment, e.g. ["abc.edu.in"].
     * A student registering with `x@abc.edu.in` can self-verify by e-mail.
     */
    emailDomains: { type: [{ type: String, lowercase: true, trim: true }], default: [] },
    verificationEnabled: { type: Boolean, default: true },

    logoUrl: { type: String, trim: true },
    website: { type: String, trim: true },
    status: { type: String, enum: ['ACTIVE', 'PENDING', 'INACTIVE'], default: 'ACTIVE', index: true },

    /** Denormalised counters kept fresh by service-layer rollups. */
    stats: {
      studentCount: { type: Number, default: 0, min: 0 },
      verifiedCount: { type: Number, default: 0, min: 0 },
      serviceCount: { type: Number, default: 0, min: 0 },
      openJobCount: { type: Number, default: 0, min: 0 },
    },

    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

collegeSchema.plugin(toJSON);

collegeSchema.index({ name: 'text', city: 'text', shortName: 'text' });
collegeSchema.index({ city: 1, status: 1 });
collegeSchema.index({ emailDomains: 1 });

/** Find the college that owns an e-mail domain, if any. */
collegeSchema.statics.findByEmail = function findByEmail(email) {
  const domain = String(email || '').split('@')[1]?.toLowerCase();
  if (!domain) return null;
  return this.findOne({ emailDomains: domain, status: 'ACTIVE' });
};

module.exports = model('College', collegeSchema);
