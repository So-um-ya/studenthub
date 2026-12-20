'use strict';

const authService = require('../services/authService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { REFRESH_COOKIE, refreshCookieOptions } = require('../utils/token');

/**
 * Auth endpoints (spec §9).
 *
 * The refresh token is written to an httpOnly cookie scoped to `/api/auth`, so
 * ordinary API calls never carry it and page JavaScript cannot read it. The
 * access token goes in the JSON body for the client to hold in memory — short
 * lived, and never persisted to localStorage by our own frontend.
 *
 * The body also echoes `refreshToken` for non-browser clients (the future React
 * Native app) that have no cookie jar. Browsers should ignore it and rely on
 * the cookie.
 */

/** Attach the rotating refresh cookie and hand back the rest of the payload. */
function withSession(res, { refreshToken, ...rest }) {
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  return { ...rest, refreshToken };
}

const register = asyncHandler(async (req, res) => {
  const result = await authService.register({
    ...req.body,
    userAgent: req.headers['user-agent'],
  });
  return created(res, withSession(res, result), 'Welcome to StudentHub');
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    ...req.body,
    userAgent: req.headers['user-agent'],
  });
  return ok(res, withSession(res, result), { message: 'Signed in' });
});

/**
 * Rotate the session. The presented token is invalidated on use, and reuse of
 * an already-spent token wipes every session — see `authService.refresh`.
 */
const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refresh({
    refreshToken: req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken,
    userAgent: req.headers['user-agent'],
  });
  return ok(res, withSession(res, result));
});

const logout = asyncHandler(async (req, res) => {
  await authService.logout({
    userId: req.userId,
    refreshToken: req.cookies?.[REFRESH_COOKIE],
    all: req.body?.all,
  });
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
  return ok(res, { ok: true }, { message: 'Signed out' });
});

const me = asyncHandler(async (req, res) => ok(res, await authService.me(req.userId)));

const sendVerification = asyncHandler(async (req, res) => {
  const result = await authService.sendVerificationCode(req.userId);
  return ok(res, result, { message: 'Verification code sent to your college email' });
});

const confirmVerification = asyncHandler(async (req, res) => {
  const result = await authService.confirmVerification(req.userId, req.body.code);
  return ok(res, result, { message: 'Your student account is verified' });
});

/** Changing a password ends every other session, so a fresh pair comes back. */
const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.userId, {
    ...req.body,
    userAgent: req.headers['user-agent'],
  });
  return ok(res, withSession(res, result), {
    message: 'Password updated — other devices have been signed out',
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
  sendVerification,
  confirmVerification,
  changePassword,
};
