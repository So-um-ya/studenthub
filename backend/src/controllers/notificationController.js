'use strict';

const notificationService = require('../services/notificationService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, paginated, noContent } = require('../utils/apiResponse');

/**
 * In-app notifications (spec §18).
 *
 * Notifications are written by the services that cause them — a request being
 * accepted, a message arriving, an escrow release — never by a client. This
 * controller only reads and dismisses them.
 *
 * The delivery channel is deliberately one layer removed: `notificationService`
 * persists the row and emits it over the socket, so adding e-mail or push later
 * is a change inside that service and nothing else.
 */

const list = asyncHandler(async (req, res) => {
  const { page, limit, unreadOnly } = req.query;
  const { items, total, unreadCount } = await notificationService.list(req.userId, {
    page,
    limit,
    unreadOnly: unreadOnly === 'true',
  });
  return paginated(res, items, { page, limit, total, unreadCount });
});

/** Bell badge — the count on its own, cheap enough to poll or refresh on focus. */
const unreadCount = asyncHandler(async (req, res) => {
  const { unreadCount: unread } = await notificationService.list(req.userId, { limit: 1, unreadOnly: true });
  return ok(res, { unread });
});

/** Mark the listed notifications read, or every one when `ids` is omitted. */
const markRead = asyncHandler(async (req, res) =>
  ok(res, await notificationService.markRead(req.userId, req.body.ids))
);

const remove = asyncHandler(async (req, res) => {
  await notificationService.remove(req.userId, req.params.id);
  return noContent(res);
});

module.exports = { list, unreadCount, markRead, remove };
