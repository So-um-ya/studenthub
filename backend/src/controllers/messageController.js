'use strict';

const messageService = require('../services/messageService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');
const { toAttachment } = require('../middleware/upload');

/**
 * Real-time chat over HTTP (spec §17).
 *
 * Sockets deliver messages; this REST surface owns them. Every write goes
 * through `messageService`, which persists first and *then* emits — so a
 * delivered message is always a stored message, and a client that reconnects
 * after a dropped socket sees exactly the same history as one that never lost it.
 */

/**
 * Open (or reuse) a thread. Threads are context-gated: the caller must reference
 * the service, job or request being discussed, so nobody receives a cold DM
 * with no explanation. An optional `body` sends the opening line atomically.
 */
const openConversation = asyncHandler(async (req, res) => {
  const { targetId, body, ...context } = req.body;
  const conversation = await messageService.openConversation(req.userId, targetId, context);
  if (body) {
    await messageService.sendMessage(req.userId, conversation.id, { body });
    return created(res, await messageService.getConversation(req.userId, conversation.id), 'Message sent');
  }
  return created(res, conversation, 'Conversation opened');
});

const listConversations = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await messageService.listConversations(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

const getConversation = asyncHandler(async (req, res) =>
  ok(res, await messageService.getConversation(req.userId, req.params.id))
);

const listMessages = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await messageService.listMessages(
    req.userId,
    req.params.id,
    req.query
  );
  return paginated(res, items, { page, limit, total });
});

const sendMessage = asyncHandler(async (req, res) =>
  created(res, await messageService.sendMessage(req.userId, req.params.id, req.body), 'Sent')
);

/**
 * Attachment upload for chat. Files are stored and validated first; the client
 * then sends a message referencing the returned urls, so a failed upload never
 * leaves a half-sent message in the thread.
 */
const uploadAttachments = asyncHandler(async (req, res) =>
  ok(res, { files: (req.files || []).map(toAttachment) }, { message: 'Files uploaded' })
);

const markRead = asyncHandler(async (req, res) =>
  ok(res, await messageService.markRead(req.userId, req.params.id))
);

/** Badge count for the navbar — one indexed sum, safe to poll. */
const unreadCount = asyncHandler(async (req, res) =>
  ok(res, { unread: await messageService.totalUnread(req.userId) })
);

const setArchived = asyncHandler(async (req, res) =>
  ok(res, await messageService.setArchived(req.userId, req.params.id, req.body.archived), {
    message: req.body.archived ? 'Conversation archived' : 'Conversation restored',
  })
);

/** Blocking is per-conversation and one-sided; it stops delivery, not history. */
const setBlocked = asyncHandler(async (req, res) =>
  ok(res, await messageService.setBlocked(req.userId, req.params.id, req.body.blocked), {
    message: req.body.blocked ? 'Conversation blocked' : 'Conversation unblocked',
  })
);

module.exports = {
  openConversation,
  listConversations,
  getConversation,
  listMessages,
  sendMessage,
  uploadAttachments,
  markRead,
  unreadCount,
  setArchived,
  setBlocked,
};
