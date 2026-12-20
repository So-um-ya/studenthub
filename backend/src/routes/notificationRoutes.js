'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

/**
 * `/api/notifications` (spec §18).
 *
 * Notifications are read here and delivered over the socket, from the same rows.
 * The bell count is therefore never a separate counter that can drift — it is a
 * query against the same collection the list reads.
 *
 * `POST /read` with no body marks everything read, which is what the "mark all
 * read" button does. Sending it as a POST with an optional id list rather than a
 * `PATCH /:id` per notification keeps that one click to one request.
 */

const router = Router();

router.get('/', authenticate, validate(v.engagement.listNotifications), c.notification.list);
router.get('/unread', authenticate, c.notification.unreadCount);
router.post(
  '/read',
  authenticate,
  validate(v.engagement.markNotificationsRead),
  c.notification.markRead
);
router.delete('/:id', authenticate, validate(v.engagement.notificationId), c.notification.remove);

module.exports = router;
