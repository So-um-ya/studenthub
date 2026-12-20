'use strict';

/**
 * Payment provider contract.
 *
 * The marketplace never talks to a payment SDK directly — it talks to this
 * interface. v1 ships MockPaymentService (fully working, no credentials); a
 * real gateway only has to implement the same five methods.
 *
 * Every method returns a plain provider result:
 *   { providerRef, providerOrderId?, status, raw? }
 *
 * SECURITY: implementations must never return, log or persist card numbers,
 * CVVs, UPI handles or bank details. Only opaque provider references.
 */

class PaymentService {
  // eslint-disable-next-line class-methods-use-this
  get name() {
    return 'abstract';
  }

  /** True when this provider only simulates money movement. */
  // eslint-disable-next-line class-methods-use-this
  get isSimulated() {
    return true;
  }

  /**
   * Create the provider-side order/intent for an amount.
   * @param {{amount:number, currency:string, requestId:string, idempotencyKey:string, metadata?:object}} input
   */
  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async createOrder(input) {
    throw new Error('createOrder() not implemented');
  }

  /**
   * Move funds into escrow ("payment held"). For a real gateway this is where
   * the client-side checkout result gets verified.
   */
  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async capture(input) {
    throw new Error('capture() not implemented');
  }

  /** Release escrowed funds to the worker. */
  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async release(input) {
    throw new Error('release() not implemented');
  }

  /** Return escrowed funds to the customer. */
  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async refund(input) {
    throw new Error('refund() not implemented');
  }

  /**
   * Verify a provider webhook/callback signature.
   * Mock returns true; real providers must verify cryptographically.
   */
  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async verifyCallback(payload, signature) {
    return false;
  }
}

module.exports = PaymentService;
