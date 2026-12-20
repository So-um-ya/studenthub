'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireVerified } = require('../middleware/authorize');
const { writeLimiter } = require('../middleware/rateLimit');
const { uploadAttachments } = require('../middleware/upload');

/**
 * `/api/messages` — chat over REST (spec §17).
 *
 * Sockets are how a message *arrives*; this is how it is *stored*. Sending over
 * HTTP and broadcasting from the service means a dropped websocket loses a
 * notification, never a message — reconnect and `GET /conversations/:id/messages`
 * still returns everything.
 *
 * There is no "message anyone" endpoint. A conversation has to be opened from a
 * service, a job or a request, so the inbox cannot become a cold-outreach
 * channel between students who have never interacted.
 */

const router = Router();

/** Badge count for the navbar — deliberately cheap and first in the file. */
router.get('/unread', authenticate, c.message.unreadCount);

router.get(
  '/conversations',
  authenticate,
  validate(v.engagement.listConversations),
  c.message.listConversations
);
router.post(
  '/conversations',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.engagement.openConversation),
  c.message.openConversation
);

/** Upload first, then send the returned attachment descriptors with a message. */
router.post('/attachments', authenticate, requireVerified, uploadAttachments, c.message.uploadAttachments);

router.get(
  '/conversations/:id',
  authenticate,
  validate(v.engagement.conversationId),
  c.message.getConversation
);
router.get(
  '/conversations/:id/messages',
  authenticate,
  validate(v.engagement.listMessages),
  c.message.listMessages
);
router.post(
  '/conversations/:id/messages',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.engagement.sendMessage),
  c.message.sendMessage
);
router.post(
  '/conversations/:id/read',
  authenticate,
  validate(v.engagement.conversationId),
  c.message.markRead
);
router.patch(
  '/conversations/:id/archive',
  authenticate,
  validate(v.engagement.setArchived),
  c.message.setArchived
);
/** Blocking is per-participant: it stops inbound messages without deleting history. */
router.patch(
  '/conversations/:id/block',
  authenticate,
  validate(v.engagement.setBlocked),
  c.message.setBlocked
);

module.exports = router;
