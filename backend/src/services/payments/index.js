'use strict';

const PaymentService = require('./PaymentService');
const MockPaymentService = require('./MockPaymentService');
const RazorpayPaymentService = require('./RazorpayPaymentService');
const env = require('../../config/env');
const logger = require('../../config/logger');

/**
 * Provider factory — the single place that decides which gateway is live.
 * Switch with PAYMENT_PROVIDER in .env; no marketplace code changes.
 */

const REGISTRY = {
  mock: MockPaymentService,
  razorpay: RazorpayPaymentService,
};

let instance = null;

function createProvider(name = env.payments.provider) {
  const key = String(name || 'mock').toLowerCase();
  const Provider = REGISTRY[key];
  if (!Provider) {
    logger.warn(`Unknown PAYMENT_PROVIDER "${key}" — falling back to the simulated provider`);
    return new MockPaymentService();
  }
  return new Provider();
}

/** Memoised singleton, since providers are stateless. */
function getProvider() {
  if (!instance) {
    instance = createProvider();
    logger.info(`Payment provider: ${instance.name}${instance.isSimulated ? ' (simulated)' : ''}`);
  }
  return instance;
}

/** Tests swap in a stub provider through this. */
function setProvider(provider) {
  instance = provider;
  return instance;
}

module.exports = {
  PaymentService,
  MockPaymentService,
  RazorpayPaymentService,
  createProvider,
  getProvider,
  setProvider,
  REGISTRY,
};
