'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

/** "Saved workers" shortlist shown on the customer dashboard. */
const savedWorkerSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    worker: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    note: { type: String, trim: true, maxlength: 300 },
    /** Optional service that prompted the save. */
    service: { type: Schema.Types.ObjectId, ref: 'Service', default: null },
  },
  { timestamps: true }
);

savedWorkerSchema.plugin(toJSON);
savedWorkerSchema.index({ user: 1, worker: 1 }, { unique: true });
savedWorkerSchema.index({ user: 1, createdAt: -1 });

module.exports = model('SavedWorker', savedWorkerSchema);
