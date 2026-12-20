'use strict';

const crypto = require('crypto');
const PaymentService = require('./PaymentService');
const logger = require('../../config/logger');

/**
 * Fully working simulated provider.
 *
 * It performs no network calls and holds no credentials, so the whole
 * request → hold → complete → release flow is demoable out of the box. Refs
 * look like a real gateway's so the UI and DB shape never has to change.
 */
class MockPaymentService extends PaymentService {
  get name() {
    return 'mock';
  }

  get isSimulated() {
    return true;
  }

  // eslint-disable-next-line class-methods-use-this
  ref(prefix) {
    return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
  }

  async createOrder({ amount, currency = 'INR', requestId, idempotencyKey }) {
    const providerOrderId = this.ref('order');
    logger.debug(`mock-payment: order ${providerOrderId} for request ${requestId} (${amount} ${currency})`);
    return {
      providerOrderId,
      providerRef: null,
      status: 'CREATED',
      raw: { simulated: true, idempotencyKey },
    };
  }

  async capture({ amount, currency = 'INR', providerOrderId }) {
    // A real gateway verifies a signed checkout payload here.
    return {
      providerOrderId: providerOrderId || this.ref('order'),
      providerRef: this.ref('pay'),
      status: 'HELD',
      raw: { simulated: true, capturedAmount: amount, currency },
    };
  }

  async release({ providerRef, netAmount }) {
    return {
      providerRef: providerRef || this.ref('pay'),
      transferRef: this.ref('trf'),
      status: 'RELEASED',
      raw: { simulated: true, netAmount },
    };
  }

  async refund({ providerRef, amount }) {
    return {
      providerRef: providerRef || this.ref('pay'),
      refundRef: this.ref('rfnd'),
      status: 'REFUNDED',
      raw: { simulated: true, amount },
    };
  }

  // Nothing to verify without a real signing secret.
  async verifyCallback() {
    return true;
  }
}

module.exports = MockPaymentService;
