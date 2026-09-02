'use strict';

const crypto = require('crypto');
const PaymentService = require('./PaymentService');
const ApiError = require('../../utils/ApiError');

/**
 * Razorpay adapter — the seam where a real gateway plugs in.
 *
 * Signature verification is implemented (it needs no network call and is the
 * security-critical half), while the API calls are deliberately left to fail
 * loudly rather than pretend to move money. Set PAYMENT_PROVIDER=razorpay
 * plus RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET to activate, and fill in the
 * three `notImplemented()` bodies with the Orders/Payments/Transfers calls.
 *
 * SECURITY: keys come from the environment only — never from the client, never
 * committed. No card, UPI or bank data is accepted or stored by this class.
 */
class RazorpayPaymentService extends PaymentService {
  constructor({ keyId = process.env.RAZORPAY_KEY_ID, keySecret = process.env.RAZORPAY_KEY_SECRET } = {}) {
    super();
    this.keyId = keyId;
    this.keySecret = keySecret;
  }

  get name() {
    return 'razorpay';
  }

  get isSimulated() {
    return false;
  }

  get isConfigured() {
    return Boolean(this.keyId && this.keySecret);
  }

  // eslint-disable-next-line class-methods-use-this
  notImplemented(method) {
    throw ApiError.serviceUnavailable(
      `Razorpay ${method} is not wired up yet. Set PAYMENT_PROVIDER=mock to use simulated payments.`
    );
  }

  assertConfigured() {
    if (!this.isConfigured) {
      throw ApiError.serviceUnavailable(
        'Razorpay credentials are missing. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or use PAYMENT_PROVIDER=mock.'
      );
    }
  }

  async createOrder() {
    this.assertConfigured();
    // POST https://api.razorpay.com/v1/orders  { amount: paise, currency, receipt, notes }
    return this.notImplemented('createOrder');
  }

  async capture() {
    this.assertConfigured();
    // Verify razorpay_signature, then POST /payments/:id/capture
    return this.notImplemented('capture');
  }

  async release() {
    this.assertConfigured();
    // Razorpay Route: POST /payments/:id/transfers to the worker's linked account
    return this.notImplemented('release');
  }

  async refund() {
    this.assertConfigured();
    // POST /payments/:id/refund
    return this.notImplemented('refund');
  }

  /**
   * HMAC-SHA256 signature check, constant-time compared.
   * Works for both checkout callbacks (`order_id|payment_id`) and webhooks
   * (raw request body), depending on what the caller passes as `payload`.
   */
  async verifyCallback(payload, signature) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || this.keySecret;
    if (!secret || !signature) return false;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(typeof payload === 'string' ? payload : JSON.stringify(payload))
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

module.exports = RazorpayPaymentService;
