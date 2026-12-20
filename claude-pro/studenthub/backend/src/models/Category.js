'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 400 },
    /** Lucide-style icon name resolved by the frontend. */
    icon: { type: String, trim: true, default: 'sparkles' },
    colorToken: { type: String, trim: true, default: 'accent' },
    parent: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },

    /** Seeded keyword hints that help intent extraction map queries here. */
    keywords: { type: [{ type: String, lowercase: true, trim: true }], default: [] },

    stats: {
      serviceCount: { type: Number, default: 0, min: 0 },
      jobCount: { type: Number, default: 0, min: 0 },
      workerCount: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true }
);

categorySchema.plugin(toJSON);
categorySchema.index({ name: 'text', keywords: 'text', description: 'text' });
categorySchema.index({ isActive: 1, order: 1 });

module.exports = model('Category', categorySchema);
