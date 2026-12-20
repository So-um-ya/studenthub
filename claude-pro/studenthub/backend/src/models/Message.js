'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const { attachmentSchema } = require('./shared/common.schema');

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    body: { type: String, trim: true, maxlength: 4000, default: '' },
    attachments: { type: [attachmentSchema], default: [] },

    /** Non-user messages: "request accepted", "payment released", … */
    systemEvent: {
      type: String,
      enum: [
        null,
        'REQUEST_CREATED',
        'REQUEST_ACCEPTED',
        'REQUEST_REJECTED',
        'WORK_DELIVERED',
        'REQUEST_COMPLETED',
        'PAYMENT_HELD',
        'PAYMENT_RELEASED',
      ],
      default: null,
    },

    deliveredAt: { type: Date, default: Date.now },
    readAt: { type: Date, default: null, index: true },
    editedAt: { type: Date, default: null },
    deletedForSender: { type: Boolean, default: false },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

messageSchema.plugin(toJSON);

messageSchema.index({ conversation: 1, createdAt: -1 });
messageSchema.index({ recipient: 1, readAt: 1 });

messageSchema.pre('validate', function requireContent(next) {
  const hasText = Boolean(this.body && this.body.trim());
  if (!hasText && !this.attachments.length && !this.systemEvent) {
    return next(new Error('A message needs text, an attachment or a system event'));
  }
  return next();
});

module.exports = model('Message', messageSchema);
