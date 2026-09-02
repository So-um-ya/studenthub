'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const {
  REPORT_TARGETS,
  REPORT_REASONS,
  REPORT_STATUS,
  MODERATION_ACTIONS,
} = require('../config/constants');

const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    targetType: { type: String, enum: Object.values(REPORT_TARGETS), required: true, index: true },
    /** Polymorphic id — resolved by targetType in the admin UI. */
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
    /** Owner of the reported content, denormalised for moderation queues. */
    targetOwner: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },

    reason: { type: String, enum: Object.values(REPORT_REASONS), required: true, index: true },
    description: { type: String, trim: true, maxlength: 2000 },
    evidenceUrls: { type: [{ type: String, trim: true, maxlength: 500 }], default: [] },

    status: {
      type: String,
      enum: Object.values(REPORT_STATUS),
      default: REPORT_STATUS.OPEN,
      index: true,
    },
    action: {
      type: String,
      enum: Object.values(MODERATION_ACTIONS),
      default: MODERATION_ACTIONS.NONE,
    },

    adminNotes: {
      type: [
        new Schema(
          {
            admin: { type: Schema.Types.ObjectId, ref: 'User' },
            note: { type: String, trim: true, maxlength: 1000 },
            at: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },

    handledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    handledAt: { type: Date, default: null },
    resolutionSummary: { type: String, trim: true, maxlength: 1000 },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

reportSchema.plugin(toJSON);

// A user may report the same target once — repeats update the existing report.
reportSchema.index({ reporter: 1, targetType: 1, targetId: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ targetType: 1, targetId: 1, status: 1 });

module.exports = model('Report', reportSchema);
