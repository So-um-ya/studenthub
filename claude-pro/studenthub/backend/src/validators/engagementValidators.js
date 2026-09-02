'use strict';

const { z, objectId, text, optionalText, pageQuery, idParam } = require('./common');
const { PAYMENT_STATUS, NOTIFICATION_TYPES } = require('../config/constants');

/**
 * Messaging, reviews, payments and notifications.
 *
 * Chat is context-gated (spec §17): you open a thread *from* a service, a job or
 * a request, so the other student always knows why a stranger is writing. That
 * rule lives in `messageService.resolveContext`; this file just makes sure one
 * of those three references is present.
 */

/* -------------------------------- messaging -------------------------------- */

const attachment = z.object({
  url: z.string().trim().min(1).max(500),
  name: optionalText(200),
  mimeType: optionalText(120),
  size: z.number().int().min(0).max(50 * 1024 * 1024).optional(),
});

const openConversation = z
  .object({
    targetId: objectId,
    serviceId: objectId.optional(),
    jobId: objectId.optional(),
    requestId: objectId.optional(),
    /** Optional opening line, sent as the first message. */
    body: text(1, 4000).optional(),
  })
  .refine((v) => Boolean(v.serviceId || v.jobId || v.requestId), {
    message: 'Open the chat from a service, job or request',
    path: ['serviceId'],
  });

const sendMessage = z
  .object({
    body: z.string().trim().max(4000).default(''),
    attachments: z.array(attachment).max(4).default([]),
  })
  .refine((v) => v.body.length > 0 || v.attachments.length > 0, {
    message: 'Write something or attach a file',
    path: ['body'],
  });

const listConversations = pageQuery(20, 50).extend({
  archived: z.enum(['true', 'false']).optional(),
  unreadOnly: z.enum(['true', 'false']).optional(),
});

const listMessages = pageQuery(30, 100).extend({
  /** Cursor pagination for scroll-back: messages older than this id. */
  before: objectId.optional(),
});

/* --------------------------------- reviews --------------------------------- */

const aspects = z
  .object({
    quality: z.number().int().min(1).max(5).optional(),
    communication: z.number().int().min(1).max(5).optional(),
    punctuality: z.number().int().min(1).max(5).optional(),
    value: z.number().int().min(1).max(5).optional(),
  })
  .partial();

const createReview = z.object({
  requestId: objectId,
  rating: z.number().int().min(1).max(5),
  comment: text(10, 2000),
  aspects: aspects.optional(),
  /**
   * Endorsements are filtered server-side against the skills the worker
   * actually claims, so a review cannot mint a new skill for someone.
   */
  endorsedSkills: z.array(text(1, 60)).max(8).default([]),
  wouldRecommend: z.boolean().optional(),
});

const updateReview = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    comment: text(10, 2000).optional(),
    aspects: aspects.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const listReviews = pageQuery(10, 50).extend({
  direction: z.enum(['CUSTOMER_TO_WORKER', 'WORKER_TO_CUSTOMER']).optional(),
});

/* -------------------------------- payments -------------------------------- */

/**
 * Simulated escrow (spec §19). Note what is *not* here: no card number, no CVV,
 * no expiry. The mock provider takes an opaque `providerPayload` exactly as a
 * real gateway would return one after handling the card itself, so raw card
 * data never reaches this API — and never will when Razorpay is wired in.
 */
const holdPayment = z.object({
  providerPayload: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  signature: optionalText(500),
});

const listPayments = pageQuery(20, 50).extend({
  role: z.enum(['CUSTOMER', 'WORKER']).optional(),
  status: z.enum(Object.values(PAYMENT_STATUS)).optional(),
});

const quotePayment = z.object({
  amount: z.coerce.number().min(0).max(1_000_000),
});

/* ------------------------------ notifications ----------------------------- */

const listNotifications = pageQuery(20, 50).extend({
  unreadOnly: z.enum(['true', 'false']).optional(),
  type: z.enum(Object.values(NOTIFICATION_TYPES)).optional(),
});

/** Mark specific notifications read, or all of them when `ids` is omitted. */
const markNotificationsRead = z.object({
  ids: z.array(objectId).max(200).optional(),
});

module.exports = {
  openConversation: { body: openConversation },
  sendMessage: { params: idParam, body: sendMessage },
  listConversations: { query: listConversations },
  listMessages: { params: idParam, query: listMessages },
  conversationId: { params: idParam },
  setArchived: { params: idParam, body: z.object({ archived: z.boolean() }) },
  setBlocked: { params: idParam, body: z.object({ blocked: z.boolean() }) },

  createReview: { body: createReview },
  updateReview: { params: idParam, body: updateReview },
  listReviews: { params: idParam, query: listReviews },
  listServiceReviews: { params: idParam, query: pageQuery(10, 50) },
  reviewId: { params: idParam },

  holdPayment: { params: idParam, body: holdPayment },
  releasePayment: { params: idParam, body: z.object({ note: optionalText(300) }) },
  refundPayment: { params: idParam, body: z.object({ reason: optionalText(300) }) },
  listPayments: { query: listPayments },
  quotePayment: { query: quotePayment },
  requestIdParam: { params: idParam },

  listNotifications: { query: listNotifications },
  markNotificationsRead: { body: markNotificationsRead },
  notificationId: { params: idParam },
};
