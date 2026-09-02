'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const embeddingSchema = require('./shared/embedding.schema');

const skillSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', index: true },

    /**
     * Alternative spellings users actually type ("js", "node js", "reactjs").
     * Used by the lexical half of hybrid search before embeddings are involved.
     */
    aliases: { type: [{ type: String, lowercase: true, trim: true }], default: [] },

    /**
     * Curated adjacency, e.g. React ↔ Frontend ↔ JavaScript. Gives the ranker a
     * cheap, explainable relatedness signal that does not depend on the LLM.
     */
    relatedSkills: { type: [{ type: Schema.Types.ObjectId, ref: 'Skill' }], default: [] },

    description: { type: String, trim: true, maxlength: 300 },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, default: 0, min: 0 },

    embedding: { type: embeddingSchema, default: () => ({}) },
  },
  { timestamps: true }
);

skillSchema.plugin(toJSON);
skillSchema.index({ name: 'text', aliases: 'text' });
skillSchema.index({ usageCount: -1 });

/** Resolve free-text skill names (or aliases) to Skill documents. */
skillSchema.statics.resolveMany = function resolveMany(names = []) {
  const normalised = names.map((n) => String(n).toLowerCase().trim()).filter(Boolean);
  if (!normalised.length) return Promise.resolve([]);
  return this.find({
    $or: [{ slug: { $in: normalised } }, { aliases: { $in: normalised } }],
  });
};

module.exports = model('Skill', skillSchema);
