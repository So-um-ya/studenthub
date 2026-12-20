'use strict';

const logger = require('../config/logger');

/**
 * Thin indirection over Socket.IO so services can emit real-time events
 * without importing the server (and without a circular dependency).
 * Every emit is a no-op until `register(io)` has been called, which keeps
 * unit tests free of socket plumbing.
 */
let io = null;

/** Room helpers — one private room per user, one per conversation. */
const userRoom = (userId) => `user:${userId}`;
const conversationRoom = (conversationId) => `conversation:${conversationId}`;

function register(server) {
  io = server;
}

function getIO() {
  return io;
}

/** Emit to every socket a user has open (multi-tab / multi-device). */
function toUser(userId, event, payload) {
  if (!io || !userId) return;
  try {
    io.to(userRoom(String(userId))).emit(event, payload);
  } catch (err) {
    logger.warn(`socket emit failed (${event}): ${err.message}`);
  }
}

function toUsers(userIds = [], event, payload) {
  for (const id of userIds) toUser(id, event, payload);
}

/** Emit to everyone currently viewing a conversation. */
function toConversation(conversationId, event, payload, { exceptSocketId } = {}) {
  if (!io || !conversationId) return;
  try {
    const room = io.to(conversationRoom(String(conversationId)));
    if (exceptSocketId) room.except(exceptSocketId).emit(event, payload);
    else room.emit(event, payload);
  } catch (err) {
    logger.warn(`socket emit failed (${event}): ${err.message}`);
  }
}

/** Broadcast (admin dashboards, live platform counters). */
function broadcast(event, payload) {
  if (!io) return;
  io.emit(event, payload);
}

/** True when the user has at least one live socket. */
async function isUserOnline(userId) {
  if (!io) return false;
  const sockets = await io.in(userRoom(String(userId))).fetchSockets();
  return sockets.length > 0;
}

module.exports = {
  register,
  getIO,
  toUser,
  toUsers,
  toConversation,
  broadcast,
  isUserOnline,
  userRoom,
  conversationRoom,
};
