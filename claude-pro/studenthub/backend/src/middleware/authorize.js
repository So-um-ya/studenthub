'use strict';

const ApiError = require('../utils/ApiError');
const { ROLES } = require('../config/constants');

/**
 * Role gate. `requireRole('ADMIN')` — must run after `authenticate`.
 * @param {...string} roles
 */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('This area is restricted'));
    }
    return next();
  };
}

const requireAdmin = requireRole(ROLES.ADMIN);

/** Only verified students may transact (post jobs, publish services, request). */
function requireVerified(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.role === ROLES.ADMIN || req.user.isVerified) return next();
  return next(
    ApiError.forbidden(
      'Verify your student account first — check Settings → Verification to confirm your college email.'
    )
  );
}

/**
 * Allow the resource owner or an admin. `getOwnerId` receives the request and
 * returns the owning user id (may be async).
 */
function requireOwnerOrAdmin(getOwnerId) {
  return async (req, _res, next) => {
    try {
      if (!req.user) return next(ApiError.unauthorized());
      if (req.user.role === ROLES.ADMIN) return next();
      const ownerId = await getOwnerId(req);
      if (ownerId && String(ownerId) === req.userId) return next();
      return next(ApiError.forbidden('You can only modify your own content'));
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { requireRole, requireAdmin, requireVerified, requireOwnerOrAdmin };
