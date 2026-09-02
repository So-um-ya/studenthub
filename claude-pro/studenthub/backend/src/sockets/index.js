'use strict';

const { Server } = require('socket.io');

const env = require('../config/env');
const logger = require('../config/logger');
const { User, Conversation } = require('../models');
const { verifyAccessToken } = require('../utils/token');
const { ACCOUNT_STATUS } = require('../config/constants');
const messageService = require('../services/messageService');
const emitter = require('./emitter');

/**
 * The real-time layer (spec §17).
 *
 * What sockets are for here: delivery, presence, typing and read receipts.
 * What they are *not* for: creating data. Messages are sent over REST and
 * broadcast from the service layer, so a flaky connection loses a notification
 * rather than a message — reconnect and the thread is still complete. That also
 * means every write goes through the same validation and authorisation as any
 * other request, instead of a second, socket-shaped code path that has to be
 * secured all over again.
 *
 * Rooms are the authorisation boundary. A socket only ever joins `user:<own id>`
 * and the conversation rooms it has proved membership of, so "emit to this
 * conversation" cannot reach someone who is not in it.
 */

/** userId → number of live sockets, so multi-tab does not flap presence. */
const liveSockets = new Map();

/** Conversation partners who should hear about this student going on/offline. */
async function partnerIds(userId) {
  const rows = await Conversation.find({ participants: userId }).select('participants').lean();
  const ids = new Set();
  for (const row of rows) {
    for (const participant of row.participants || []) {
      const id = String(participant);
      if (id !== String(userId)) ids.add(id);
    }
  }
  return [...ids];
}

async function announcePresence(userId, isOnline) {
  try {
    const partners = await partnerIds(userId);
    emitter.toUsers(partners, 'presence:update', {
      userId: String(userId),
      isOnline,
      at: new Date(),
    });
  } catch (err) {
    logger.debug(`presence announce failed: ${err.message}`);
  }
}

/**
 * Verify the access token on the handshake. The same rules as the REST guard:
 * a banned or suspended account gets no socket, so a suspension takes effect on
 * the chat immediately rather than whenever the tab is next reloaded.
 */
async function authenticateSocket(socket, next) {
  try {
    const raw =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    if (!raw) return next(new Error('Sign in to connect'));

    const payload = verifyAccessToken(raw);
    const user = await User.findById(payload.sub).select('name avatarUrl accountStatus moderation');
    if (!user) return next(new Error('Account no longer exists'));
    if (user.accountStatus === ACCOUNT_STATUS.BANNED || user.isBlocked()) {
      return next(new Error('This account cannot connect'));
    }

    socket.data.userId = String(user._id);
    socket.data.name = user.name;
    return next();
  } catch (err) {
    // Never hand the client a stack trace or a token-internal detail.
    logger.debug(`socket auth rejected: ${err.message}`);
    return next(new Error(err.name === 'TokenExpiredError' ? 'Session expired' : 'Invalid session'));
  }
}

/** Run a socket handler, turning any failure into a safe client-visible error. */
function guard(socket, event, handler) {
  socket.on(event, async (payload, ack) => {
    try {
      const result = await handler(payload || {});
      if (typeof ack === 'function') ack({ success: true, data: result ?? null });
    } catch (err) {
      const clientSafe = err.statusCode && err.statusCode < 500 ? err.message : 'Something went wrong';
      if (!err.statusCode || err.statusCode >= 500) {
        logger.error(`socket ${event} failed`, { message: err.message, userId: socket.data.userId });
      }
      if (typeof ack === 'function') ack({ success: false, message: clientSafe });
      else socket.emit('socket:error', { event, message: clientSafe });
    }
  });
}

/**
 * Attach Socket.IO to an existing HTTP server and wire it into the emitter the
 * services already call.
 * @param {import('http').Server} httpServer
 */
function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    // A message plus a few attachment descriptors — never a file body.
    maxHttpBufferSize: 1e6,
    pingTimeout: 25000,
  });

  io.use(authenticateSocket);

  io.on('connection', async (socket) => {
    const userId = socket.data.userId;
    socket.join(emitter.userRoom(userId));

    const previous = liveSockets.get(userId) || 0;
    liveSockets.set(userId, previous + 1);
    if (previous === 0) announcePresence(userId, true);

    /** Unread badge on connect, so a reconnecting tab is immediately correct. */
    try {
      socket.emit('unread:count', await messageService.totalUnread(userId));
    } catch {
      /* non-fatal: the REST endpoint will fill it in */
    }

    /**
     * Joining is where membership is proved — the service throws for a
     * conversation that is not this student's, so the room join never happens.
     */
    guard(socket, 'conversation:join', async ({ conversationId }) => {
      await messageService.loadParticipantConversation(conversationId, userId);
      socket.join(emitter.conversationRoom(conversationId));
      return { joined: String(conversationId) };
    });

    guard(socket, 'conversation:leave', async ({ conversationId }) => {
      socket.leave(emitter.conversationRoom(conversationId));
      return { left: String(conversationId) };
    });

    /**
     * Typing indicators trust the room, not the payload: the socket can only be
     * in this room if the join above already checked the database, so there is no
     * second query on every keystroke.
     */
    const relayTyping = (isTyping) => async ({ conversationId }) => {
      const room = emitter.conversationRoom(conversationId);
      if (!socket.rooms.has(room)) return { ignored: true };
      emitter.toConversation(conversationId, 'typing', {
        conversationId: String(conversationId),
        userId,
        name: socket.data.name,
        isTyping,
      }, { exceptSocketId: socket.id });
      return { ok: true };
    };
    guard(socket, 'typing:start', relayTyping(true));
    guard(socket, 'typing:stop', relayTyping(false));

    /** Read receipts. The service does the write and the notify. */
    guard(socket, 'conversation:read', async ({ conversationId }) =>
      messageService.markRead(userId, conversationId)
    );

    /** "Are these students online right now?" — for the chat list's dots. */
    guard(socket, 'presence:check', async ({ userIds = [] }) => {
      const ids = (Array.isArray(userIds) ? userIds : []).slice(0, 50).map(String);
      const online = ids.filter((id) => (liveSockets.get(id) || 0) > 0);
      return { online };
    });

    socket.on('disconnect', async (reason) => {
      const remaining = (liveSockets.get(userId) || 1) - 1;
      if (remaining <= 0) {
        liveSockets.delete(userId);
        announcePresence(userId, false);
        User.updateOne({ _id: userId }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
      } else {
        liveSockets.set(userId, remaining);
      }
      logger.debug(`socket disconnected (${reason}) user=${userId}`);
    });
  });

  // From here on, every service-level emit reaches real clients.
  emitter.register(io);
  logger.info('Socket.IO ready');
  return io;
}

module.exports = { initSockets, liveSockets };
