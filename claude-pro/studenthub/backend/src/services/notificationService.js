'use strict';

const { Notification, User } = require('../models');
const emitter = require('../sockets/emitter');
const logger = require('../config/logger');
const { NOTIFICATION_TYPES } = require('../config/constants');

/**
 * Notification fan-out.
 *
 * v1 delivers in-app only, but every notification is persisted with a
 * `channels` block so an email/push worker can later drain `channels.email
 * .queuedAt = null` rows without a schema migration.
 */

/** Per-type copy, so notification wording lives in exactly one place. */
const TEMPLATES = {
  [NOTIFICATION_TYPES.REQUEST_CREATED]: (ctx) => ({
    title: 'New service request',
    body: `${ctx.actorName} requested "${ctx.subject}"`,
    link: `/requests/${ctx.requestId}`,
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.REQUEST_ACCEPTED]: (ctx) => ({
    title: 'Request accepted',
    body: `${ctx.actorName} accepted your request for "${ctx.subject}"`,
    link: `/requests/${ctx.requestId}`,
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.REQUEST_REJECTED]: (ctx) => ({
    title: 'Request declined',
    body: `${ctx.actorName} declined your request for "${ctx.subject}"`,
    link: `/requests/${ctx.requestId}`,
  }),
  [NOTIFICATION_TYPES.REQUEST_COMPLETED]: (ctx) => ({
    title: 'Work completed',
    body: `"${ctx.subject}" is marked complete — leave a review`,
    link: `/requests/${ctx.requestId}`,
  }),
  [NOTIFICATION_TYPES.MESSAGE_RECEIVED]: (ctx) => ({
    title: `New message from ${ctx.actorName}`,
    body: ctx.preview,
    link: `/messages/${ctx.conversationId}`,
  }),
  [NOTIFICATION_TYPES.JOB_APPLICATION]: (ctx) => ({
    title: 'New application',
    body: `${ctx.actorName} applied to "${ctx.subject}"`,
    link: `/jobs/${ctx.jobId}`,
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.JOB_APPLICATION_ACCEPTED]: (ctx) => ({
    title: 'You got the job',
    body: `${ctx.actorName} accepted your application for "${ctx.subject}"`,
    link: `/requests/${ctx.requestId || ''}`,
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.JOB_APPLICATION_REJECTED]: (ctx) => ({
    title: 'Application not selected',
    body: `Your application for "${ctx.subject}" was not selected`,
    link: `/jobs/${ctx.jobId}`,
  }),
  [NOTIFICATION_TYPES.PAYMENT_STATUS]: (ctx) => ({
    title: `Payment ${String(ctx.status || '').toLowerCase()}`,
    body: ctx.body || `Payment for "${ctx.subject}" is now ${ctx.status}`,
    link: `/requests/${ctx.requestId}`,
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.REVIEW_RECEIVED]: (ctx) => ({
    title: `New ${ctx.rating}★ review`,
    body: `${ctx.actorName} reviewed your work on "${ctx.subject}"`,
    link: `/profile/${ctx.revieweeId}`,
  }),
  [NOTIFICATION_TYPES.VERIFICATION]: (ctx) => ({
    title: ctx.verified ? 'Student verified' : 'Verification update',
    body: ctx.body || 'Your student status is now verified.',
    link: '/dashboard',
  }),
  [NOTIFICATION_TYPES.ADMIN_ACTION]: (ctx) => ({
    title: ctx.title || 'Account update',
    body: ctx.body || '',
    link: '/dashboard',
    priority: 'HIGH',
  }),
  [NOTIFICATION_TYPES.REPORT_UPDATE]: (ctx) => ({
    title: 'Report update',
    body: ctx.body || 'Your report has been reviewed.',
    link: '/dashboard',
  }),
};

/**
 * Create + push a notification. Failures are logged, never thrown: a broken
 * notification must not roll back the business action that triggered it.
 */
async function notify(userId, type, context = {}) {
  try {
    if (!userId || !TEMPLATES[type]) return null;
    const target = String(userId);
    if (context.actorId && String(context.actorId) === target) return null; // no self-notifications

    const tpl = TEMPLATES[type](context);
    const doc = await Notification.create({
      user: target,
      type,
      title: tpl.title,
      body: tpl.body,
      link: tpl.link,
      priority: tpl.priority || 'NORMAL',
      actor: context.actorId || null,
      data: context.data || {},
    });

    const payload = doc.toJSON();
    emitter.toUser(target, 'notification:new', payload);
    const unreadCount = await Notification.countDocuments({ user: target, isRead: false });
    emitter.toUser(target, 'notification:count', { unreadCount });
    return payload;
  } catch (err) {
    logger.warn(`notify(${type}) failed: ${err.message}`);
    return null;
  }
}

/** Fan a single notification out to several recipients. */
function notifyMany(userIds = [], type, context) {
  return Promise.all([...new Set(userIds.map(String))].map((id) => notify(id, type, context)));
}

async function list(userId, { page = 1, limit = 20, unreadOnly = false } = {}) {
  const filter = { user: userId };
  if (unreadOnly) filter.isRead = false;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('actor', 'name avatarUrl')
      .lean({ virtuals: true }),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: userId, isRead: false }),
  ]);
  return { items: items.map(withId), total, unreadCount };
}

function withId(doc) {
  if (doc?._id) {
    doc.id = String(doc._id);
    delete doc._id;
  }
  if (doc?.actor?._id) {
    doc.actor.id = String(doc.actor._id);
    delete doc.actor._id;
  }
  return doc;
}

async function markRead(userId, ids) {
  const filter = { user: userId, isRead: false };
  if (Array.isArray(ids) && ids.length) filter._id = { $in: ids };
  await Notification.updateMany(filter, { $set: { isRead: true, readAt: new Date() } });
  const unreadCount = await Notification.countDocuments({ user: userId, isRead: false });
  emitter.toUser(userId, 'notification:count', { unreadCount });
  return { unreadCount };
}

async function remove(userId, id) {
  await Notification.deleteOne({ _id: id, user: userId });
  return markRead(userId, []);
}

/** Resolve a display name once, for templates that mention the actor. */
async function actorName(userId) {
  if (!userId) return 'Someone';
  const user = await User.findById(userId).select('name').lean();
  return user?.name || 'Someone';
}

module.exports = { notify, notifyMany, list, markRead, remove, actorName, TEMPLATES };
