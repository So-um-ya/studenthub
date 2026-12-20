'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');

const conversationSchema = new Schema(
  {
    /** Exactly two participants for now; the shape allows groups later. */
    participants: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length === 2,
        message: 'A direct conversation needs exactly two participants',
      },
    },

    /** Why the two students are allowed to talk (spec §19). */
    context: {
      kind: {
        type: String,
        enum: ['REQUEST', 'JOB', 'SERVICE_ENQUIRY', 'APPLICATION'],
        required: true,
      },
      request: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', default: null },
      job: { type: Schema.Types.ObjectId, ref: 'JobPost', default: null },
      service: { type: Schema.Types.ObjectId, ref: 'Service', default: null },
    },

    lastMessage: {
      body: { type: String, trim: true, maxlength: 300 },
      sender: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      at: { type: Date, default: null },
      hasAttachment: { type: Boolean, default: false },
    },

    /** userId → unread count. A Map keeps this atomic-updatable per user. */
    unread: { type: Map, of: Number, default: () => new Map() },

    archivedBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    blockedBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    messageCount: { type: Number, default: 0, min: 0 },

    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

conversationSchema.plugin(toJSON);

conversationSchema.index({ participants: 1, updatedAt: -1 });
conversationSchema.index({ 'context.request': 1 }, { sparse: true });
conversationSchema.index({ 'lastMessage.at': -1 });

/** Find-or-create the single conversation for a pair + context. */
conversationSchema.statics.findOrCreate = async function findOrCreate(a, b, context) {
  const participants = [String(a), String(b)].sort();
  const existing = await this.findOne({ participants: { $all: participants, $size: 2 } });
  if (existing) {
    // Attach richer context if the conversation started as a plain enquiry.
    if (context?.request && !existing.context.request) {
      existing.context.request = context.request;
      existing.context.kind = 'REQUEST';
      await existing.save();
    }
    return existing;
  }
  return this.create({
    participants,
    context: { kind: context?.kind || 'SERVICE_ENQUIRY', ...context },
    unread: new Map([
      [participants[0], 0],
      [participants[1], 0],
    ]),
  });
};

module.exports = model('Conversation', conversationSchema);
