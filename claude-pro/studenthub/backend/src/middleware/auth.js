'use strict';

const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/token');
const { ACCOUNT_STATUS } = require('../config/constants');

/** Pull a bearer token from the Authorization header. */
function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

/**
 * Require a valid access token. Attaches `req.user` (lean-ish document) and
 * `req.userId`. Rejects banned/suspended accounts up front so no controller
 * has to remember to check.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized('You need to sign in to continue');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    const message =
      err.name === 'TokenExpiredError' ? 'Your session expired, please sign in again' : 'Invalid session token';
    throw ApiError.unauthorized(message, { code: err.name });
  }

  const user = await User.findById(payload.sub).populate('college', 'name slug city state');
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  if (user.accountStatus === ACCOUNT_STATUS.BANNED) {
    throw ApiError.forbidden('This account has been banned. Contact support if you believe this is a mistake.');
  }
  if (user.isBlocked()) {
    const until = user.moderation?.suspendedUntil;
    throw ApiError.forbidden(
      until ? `Account suspended until ${until.toDateString()}` : 'This account is suspended'
    );
  }

  req.user = user;
  req.userId = String(user._id);
  return next();
});

/**
 * Attach `req.user` when a token is present but never fail. Used by public
 * endpoints that personalise results for signed-in students.
 */
const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).populate('college', 'name slug city state');
    if (user && !user.isBlocked()) {
      req.user = user;
      req.userId = String(user._id);
    }
  } catch {
    // Ignore — the request continues anonymously.
  }
  return next();
});

/** Touch `lastActiveAt` at most once a minute; never blocks the response. */
const trackActivity = (req, _res, next) => {
  if (req.userId) {
    const last = req.user.lastActiveAt?.getTime() || 0;
    if (Date.now() - last > 60_000) {
      User.updateOne({ _id: req.userId }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
    }
  }
  next();
};

module.exports = { authenticate, optionalAuth, trackActivity, extractToken };
