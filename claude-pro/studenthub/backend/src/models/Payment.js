'use strict';

const { Schema, model } = require('mongoose');
const toJSON = require('./plugins/toJSON');
const { PAYMENT_STATUS } = require('../config/constants');

const paymentEventSchema = new Schema(
  {
    status: { type: String, enum: Object.values(PAYMENT_STATUS), required: true },
    at: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 300 },
    providerRef: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false }
);

/**
 * Escrow-style payment record.
 *
 * SECURITY: no card, UPI handle or bank detail is ever stored here. Only the
 * provider's opaque reference is kept, so swapping MockPaymentService for
 * Razorpay/Stripe needs no schema change.
 */
const paymentSchema = new Schema(
  {
    request: { type: Schema.Types.ObjectId, ref: 'ServiceRequest', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    worker: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', uppercase: true, maxlength: 3 },
    platformFee: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, default: 0, min: 0 },

    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.CREATED,
      index: true,
    },

    /** "mock" in v1; "razorpay"/"stripe" later. */
    provider: { type: String, trim: true, default: 'mock', index: true },
    providerRef: { type: String, trim: true, maxlength: 120, default: null },
    providerOrderId: { type: String, trim: true, maxlength: 120, default: null },

    /** Guards against double-charging on retries. */
    idempotencyKey: { type: String, trim: true, index: true, sparse: true },

    events: { type: [paymentEventSchema], default: [] },

    heldAt: { type: Date, default: null },
    releasedAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    failureReason: { type: String, trim: true, maxlength: 300 },

    isSimulated: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

paymentSchema.plugin(toJSON);

paymentSchema.index({ customer: 1, status: 1, createdAt: -1 });
paymentSchema.index({ worker: 1, status: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

/** Push a lifecycle event and set the matching timestamp. */
paymentSchema.methods.record = function record(status, { by, note, providerRef } = {}) {
  this.status = status;
  this.events.push({ status, by, note, providerRef, at: new Date() });
  if (status === PAYMENT_STATUS.HELD) this.heldAt = new Date();
  if (status === PAYMENT_STATUS.RELEASED) this.releasedAt = new Date();
  if (status === PAYMENT_STATUS.REFUNDED) this.refundedAt = new Date();
  return this;
};

module.exports = model('Payment', paymentSchema);
