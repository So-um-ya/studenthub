'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const { NOTIFICATION_TYPES } = require('../config/constants');

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: Object.values(NOTIFICATION_TYPES), required: true, index: true },

    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, trim: true, maxlength: 400 },

    /** Who triggered it (for avatars in the notification list). */
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },

    /** Deep link the frontend router can consume directly. */
    link: { type: String, trim: true, maxlength: 300 },
    /** Loose bag of ids the UI may need (requestId, jobId, …). */
    data: { type: Schema.Types.Mixed, default: {} },

    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    priority: { type: String, enum: ['LOW', 'NORMAL', 'HIGH'], default: 'NORMAL' },

    /**
     * Delivery channels. Only in-app is implemented in v1; the shape lets an
     * email/push worker pick up pending rows without a migration.
     */
    channels: {
      inApp: { sentAt: { type: Date, default: Date.now } },
      email: { queuedAt: { type: Date, default: null }, sentAt: { type: Date, default: null } },
      push: { queuedAt: { type: Date, default: null }, sentAt: { type: Date, default: null } },
    },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.plugin(toJSON);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ user: 1, createdAt: -1 });
// Auto-expire read notifications after 90 days to keep the collection small.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

module.exports = model('Notification', notificationSchema);
