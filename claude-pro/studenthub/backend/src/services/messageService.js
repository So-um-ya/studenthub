'use strict';

const { Conversation, Message, User, Service, JobPost, ServiceRequest } = require('../models');
const ApiError = require('../utils/ApiError');
const { messageCard, conversationCard } = require('../utils/serializers');
const { stripTags, isObjectId } = require('../utils/sanitize');
const { getPagination } = require('../utils/pagination');
const { NOTIFICATION_TYPES } = require('../config/constants');
const emitter = require('../sockets/emitter');
const notificationService = require('./notificationService');

/**
 * 1-to-1 messaging.
 *
 * Chat is not open DMs: a conversation needs a reason to exist (a request, a
 * job, an application, or an enquiry about a published service), which is what
 * keeps the marketplace free of cold spam.
 */

const PARTICIPANT_FIELDS = 'name avatarUrl isVerified isOnline lastActiveAt accountStatus isDemo';

/** Verify that two students are allowed to open a conversation, and why. */
async function resolveContext(userId, targetId, payload = {}) {
  if (String(userId) === String(targetId)) {
    throw ApiError.badRequest('You cannot message yourself');
  }
  const target = await User.findById(targetId).select('accountStatus name');
  if (!target || target.accountStatus === 'BANNED') throw ApiError.notFound('Student not found');

  if (payload.requestId && isObjectId(payload.requestId)) {
    const request = await ServiceRequest.findById(payload.requestId).select('customer worker service job');
    if (!request) throw ApiError.notFound('Request not found');
    const parties = [String(request.customer), String(request.worker)];
    if (!parties.includes(String(userId)) || !parties.includes(String(targetId))) {
      throw ApiError.forbidden('That request is not yours');
    }
    return { kind: 'REQUEST', request: request._id, service: request.service, job: request.job };
  }

  if (payload.jobId && isObjectId(payload.jobId)) {
    const job = await JobPost.findById(payload.jobId).select('owner');
    if (!job) throw ApiError.notFound('Job not found');
    if (![String(job.owner)].includes(String(userId)) && ![String(job.owner)].includes(String(targetId))) {
      throw ApiError.forbidden('One of you must own that job to discuss it');
    }
    return { kind: 'JOB', job: job._id };
  }

  if (payload.serviceId && isObjectId(payload.serviceId)) {
    const service = await Service.findById(payload.serviceId).select('owner status');
    if (!service) throw ApiError.notFound('Service not found');
    if (String(service.owner) !== String(targetId) && String(service.owner) !== String(userId)) {
      throw ApiError.forbidden('That service belongs to someone else');
    }
    return { kind: 'SERVICE_ENQUIRY', service: service._id };
  }

  // Fall back to an existing conversation — you may always reply to someone
  // you already have a thread with.
  const existing = await Conversation.findOne({
    participants: { $all: [String(userId), String(targetId)], $size: 2 },
  }).select('_id context');
  if (existing) return existing.context;

  throw ApiError.badRequest(
    'Start the conversation from a service, a job or a request so the other student knows the context'
  );
}

/** Open (or reuse) the thread between two students. */
async function openConversation(userId, targetId, payload = {}) {
  const context = await resolveContext(userId, targetId, payload);
  const conversation = await Conversation.findOrCreate(userId, targetId, context);
  await conversation.populate('participants', PARTICIPANT_FIELDS);
  return conversationCard(conversation, userId);
}

/** The system-generated thread that accompanies every accepted request. */
async function conversationForRequest(request, systemEvent) {
  const conversation = await Conversation.findOrCreate(request.customer, request.worker, {
    kind: 'REQUEST',
    request: request._id,
    service: request.service,
    job: request.job,
  });
  if (systemEvent) {
    await postSystemMessage(conversation, request.customer, request.worker, systemEvent);
  }
  return conversation;
}

const SYSTEM_COPY = {
  REQUEST_CREATED: 'Request sent.',
  REQUEST_ACCEPTED: 'Request accepted — you can plan the work here.',
  REQUEST_REJECTED: 'Request declined.',
  WORK_DELIVERED: 'Work marked as delivered, awaiting confirmation.',
  REQUEST_COMPLETED: 'Work confirmed as complete.',
  PAYMENT_HELD: 'Payment is held safely in escrow.',
  PAYMENT_RELEASED: 'Payment released to the worker.',
};

/** Timeline entries rendered inside the chat, attributed to no one. */
async function postSystemMessage(conversation, senderId, recipientId, systemEvent, extra = '') {
  const message = await Message.create({
    conversation: conversation._id,
    sender: senderId,
    recipient: recipientId,
    body: [SYSTEM_COPY[systemEvent] || '', extra].filter(Boolean).join(' ').slice(0, 300),
    systemEvent,
  });
  await touchConversation(conversation._id, message, { skipUnread: true });
  emitter.toConversation(conversation._id, 'message:new', messageCard(message));
  return message;
}

/** Keep the conversation's denormalised preview + unread counters current. */
async function touchConversation(conversationId, message, { skipUnread = false } = {}) {
  const update = {
    $set: {
      lastMessage: {
        body: message.body?.slice(0, 300) || (message.attachments?.length ? 'Attachment' : ''),
        sender: message.sender,
        at: message.createdAt || new Date(),
        hasAttachment: Boolean(message.attachments?.length),
      },
    },
    $inc: { messageCount: 1 },
  };
  if (!skipUnread) update.$inc[`unread.${String(message.recipient)}`] = 1;
  return Conversation.updateOne({ _id: conversationId }, update);
}

async function loadParticipantConversation(conversationId, userId) {
  const conversation = await Conversation.findById(conversationId).populate(
    'participants',
    PARTICIPANT_FIELDS
  );
  if (!conversation) throw ApiError.notFound('Conversation not found');
  const ids = conversation.participants.map((p) => String(p._id || p));
  if (!ids.includes(String(userId))) throw ApiError.forbidden('This conversation is not yours');
  return conversation;
}

/** Send a message. Socket delivery is best-effort; the DB write is the truth. */
async function sendMessage(userId, conversationId, { body, attachments = [] } = {}) {
  const conversation = await loadParticipantConversation(conversationId, userId);

  if ((conversation.blockedBy || []).some((id) => String(id) !== String(userId))) {
    throw ApiError.forbidden('This conversation has been blocked');
  }
  if ((conversation.blockedBy || []).some((id) => String(id) === String(userId))) {
    throw ApiError.badRequest('Unblock this conversation before sending a message');
  }

  const other = conversation.participants.find((p) => String(p._id) !== String(userId));
  if (!other) throw ApiError.badRequest('The other participant is no longer available');
  if (other.accountStatus === 'BANNED') throw ApiError.forbidden('This account is no longer active');

  const text = stripTags(body || '').slice(0, 4000);
  if (!text.trim() && !attachments.length) throw ApiError.badRequest('Write something first');

  const message = await Message.create({
    conversation: conversation._id,
    sender: userId,
    recipient: other._id,
    body: text,
    attachments: attachments.slice(0, 5),
  });
  await touchConversation(conversation._id, message);

  const payload = messageCard(message);
  emitter.toConversation(conversation._id, 'message:new', payload);
  emitter.toUser(other._id, 'conversation:updated', { conversationId: String(conversation._id) });

  // Only notify when they are not already looking at the thread.
  if (!emitter.isUserOnline(other._id)) {
    await notificationService.notify(other._id, NOTIFICATION_TYPES.MESSAGE_RECEIVED, {
      actorId: userId,
      actorName: await notificationService.actorName(userId),
      preview: text.slice(0, 120) || 'Sent an attachment',
      conversationId: String(conversation._id),
    });
  }
  return payload;
}

async function listConversations(userId, query = {}) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { participants: userId };
  if (String(query.archived) === 'true') filter.archivedBy = userId;
  else filter.archivedBy = { $ne: userId };

  const [rows, total] = await Promise.all([
    Conversation.find(filter)
      .populate('participants', PARTICIPANT_FIELDS)
      .sort({ 'lastMessage.at': -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit),
    Conversation.countDocuments(filter),
  ]);

  const items = rows.map((c) => conversationCard(c, userId)).filter((c) => c.otherUser);
  return { items, total, page, limit };
}

async function getConversation(userId, conversationId) {
  const conversation = await loadParticipantConversation(conversationId, userId);
  return conversationCard(conversation, userId);
}

async function listMessages(userId, conversationId, query = {}) {
  await loadParticipantConversation(conversationId, userId);
  const { page, limit, skip } = getPagination(query, { defaultLimit: 30, maxLimit: 100 });

  const filter = { conversation: conversationId };
  // Cursor pagination for infinite scroll upward.
  if (query.before) filter.createdAt = { $lt: new Date(query.before) };

  const [rows, total] = await Promise.all([
    Message.find(filter)
      .populate('sender', 'name avatarUrl')
      .sort({ createdAt: -1 })
      .skip(query.before ? 0 : skip)
      .limit(limit),
    Message.countDocuments({ conversation: conversationId }),
  ]);

  // Oldest-first for rendering.
  return { items: rows.reverse().map(messageCard), total, page, limit };
}

/** Mark everything the other person sent as read, and tell them. */
async function markRead(userId, conversationId) {
  const conversation = await loadParticipantConversation(conversationId, userId);
  const now = new Date();
  const result = await Message.updateMany(
    { conversation: conversationId, recipient: userId, readAt: null },
    { $set: { readAt: now } }
  );
  await Conversation.updateOne({ _id: conversationId }, { $set: { [`unread.${String(userId)}`]: 0 } });

  const other = conversation.participants.find((p) => String(p._id) !== String(userId));
  if (other && result.modifiedCount) {
    emitter.toUser(other._id, 'message:read', {
      conversationId: String(conversationId),
      readerId: String(userId),
      readAt: now,
    });
  }
  return { read: result.modifiedCount || 0 };
}

async function totalUnread(userId) {
  const rows = await Conversation.find({ participants: userId }).select('unread').lean();
  const unreadCount = rows.reduce((sum, row) => {
    const map = row.unread instanceof Map ? Object.fromEntries(row.unread) : row.unread || {};
    return sum + Number(map[String(userId)] || 0);
  }, 0);
  return { unreadCount };
}

async function setArchived(userId, conversationId, archived) {
  await loadParticipantConversation(conversationId, userId);
  const update = archived ? { $addToSet: { archivedBy: userId } } : { $pull: { archivedBy: userId } };
  await Conversation.updateOne({ _id: conversationId }, update);
  return { archived: Boolean(archived) };
}

async function setBlocked(userId, conversationId, blocked) {
  await loadParticipantConversation(conversationId, userId);
  const update = blocked ? { $addToSet: { blockedBy: userId } } : { $pull: { blockedBy: userId } };
  await Conversation.updateOne({ _id: conversationId }, update);
  return { blocked: Boolean(blocked) };
}

module.exports = {
  openConversation,
  conversationForRequest,
  postSystemMessage,
  sendMessage,
  listConversations,
  getConversation,
  listMessages,
  markRead,
  totalUnread,
  setArchived,
  setBlocked,
  loadParticipantConversation,
  PARTICIPANT_FIELDS,
};
