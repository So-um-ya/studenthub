'use strict';

const { Schema } = require('mongoose');

/**
 * Reusable sub-schema for the vector representation of a document.
 * The vector itself is produced by the Python AI service; MongoDB only stores
 * it. On MongoDB Atlas this maps directly onto a `vectorSearch` index — see
 * README ("Vector search") for the Atlas index definition.
 */
const embeddingSchema = new Schema(
  {
    vector: { type: [Number], default: undefined, select: false },
    model: { type: String, trim: true },
    dim: { type: Number },
    /** Hash of the source text, so we only re-embed when content changes. */
    sourceHash: { type: String, index: true, sparse: true },
    updatedAt: { type: Date },
  },
  { _id: false }
);

module.exports = embeddingSchema;
