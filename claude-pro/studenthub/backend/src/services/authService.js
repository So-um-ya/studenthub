'use strict';

const { User, StudentProfile, College, Rating } = require('../models');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const env = require('../config/env');
const notificationService = require('./notificationService');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  numericCode,
} = require('../utils/token');
const { VERIFICATION_METHODS, ROLES, NOTIFICATION_TYPES } = require('../config/constants');

const MAX_SESSIONS = 5;
const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 6;

/** Shape a user document for API consumers, including profile completeness. */
function publicUser(user, profile) {
  const json = user.toJSON ? user.toJSON() : user;
  return {
    id: String(json.id || json._id),
    name: json.name,
    email: json.email,
    role: json.role,
    college: json.college || null,
    department: json.department || null,
    year: json.year || null,
    avatarUrl: json.avatarUrl || null,
    isVerified: json.isVerified,
    verificationMethod: json.verificationMethod,
    accountStatus: json.accountStatus,
    settings: json.settings,
    isDemo: json.isDemo,
    createdAt: json.createdAt,
    profile: profile
      ? {
          id: String(profile.id || profile._id),
          headline: profile.headline,
          skillCount: profile.skills?.length || 0,
          isOpenToWork: profile.isOpenToWork,
          stats: profile.stats,
        }
      : null,
  };
}

/** Issue a fresh token pair and persist the hashed refresh token. */
async function issueTokens(user, { userAgent } = {}) {
  const accessToken = signAccessToken({ sub: String(user._id), role: user.role });
  const refreshToken = signRefreshToken({ sub: String(user._id) });

  const decoded = verifyRefreshToken(refreshToken);
  const sessions = (user.refreshTokens || []).filter((s) => s.expiresAt > new Date());
  sessions.push({
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(decoded.exp * 1000),
    userAgent: String(userAgent || '').slice(0, 200),
  });

  // Keep the newest N sessions so a stolen token cannot linger forever.
  user.refreshTokens = sessions.slice(-MAX_SESSIONS);
  await user.save();

  return { accessToken, refreshToken };
}

/**
 * Register a student. The college is resolved explicitly by id, or inferred
 * from the e-mail domain when it matches a known college.
 */
async function register({ name, email, password, collegeId, collegeName, department, year, userAgent }) {
  const existing = await User.findOne({ email: email.toLowerCase() }).select('_id');
  if (existing) throw ApiError.conflict('An account with that email already exists');

  let college = null;
  if (collegeId) {
    college = await College.findById(collegeId);
    if (!college) throw ApiError.badRequest('That college does not exist');
  }
  if (!college) college = await College.findByEmail(email);
  if (!college && collegeName) {
    college = await College.findOne({ name: new RegExp(`^${escapeRe(collegeName)}$`, 'i') });
  }
  if (!college) {
    throw ApiError.badRequest(
      'Pick your college from the list. If it is missing, ask an admin to add it.'
    );
  }

  const domain = email.split('@')[1]?.toLowerCase();
  const domainMatches = college.emailDomains?.includes(domain);

  const user = new User({
    name,
    email: email.toLowerCase(),
    passwordHash: await User.hashPassword(password),
    college: college._id,
    department,
    year,
    role: ROLES.STUDENT,
    // A matching college domain proves enrolment once the code is confirmed.
    verificationMethod: domainMatches
      ? VERIFICATION_METHODS.COLLEGE_EMAIL
      : VERIFICATION_METHODS.NONE,
  });

  let verificationCode = null;
  if (domainMatches && college.verificationEnabled) {
    verificationCode = numericCode();
    user.emailVerification = {
      codeHash: hashToken(verificationCode),
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
      attempts: 0,
      lastSentAt: new Date(),
    };
  }

  await user.save();

  await Promise.all([
    StudentProfile.create({
      user: user._id,
      college: college._id,
      headline: `${department || 'Student'} • ${college.shortName || college.name}`,
      availability: { days: [], slots: [], note: '' },
      location: { campus: college.name, city: college.city, state: college.state, country: college.country },
    }),
    Rating.create({ user: user._id }),
    College.updateOne({ _id: college._id }, { $inc: { 'stats.studentCount': 1 } }),
  ]);

  const tokens = await issueTokens(user, { userAgent });
  const profile = await StudentProfile.findOne({ user: user._id });
  await user.populate('college', 'name slug city state emailDomains verificationEnabled');

  // In a real deployment this code is e-mailed. Locally we log it and (in dev
  // only) return it so the flow is demoable without an SMTP server.
  if (verificationCode) {
    logger.info(`Verification code for ${user.email}: ${verificationCode}`);
  }

  return {
    user: publicUser(user, profile),
    ...tokens,
    verification: verificationCode
      ? {
          required: true,
          method: VERIFICATION_METHODS.COLLEGE_EMAIL,
          devCode: env.isProd ? undefined : verificationCode,
          expiresInMinutes: CODE_TTL_MS / 60000,
        }
      : { required: false, method: user.verificationMethod, reason: domainMatches ? null : 'DOMAIN_MISMATCH' },
  };
}

function escapeRe(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function login({ email, password, userAgent }) {
  const user = await User.findOne({ email: String(email).toLowerCase() }).select(
    '+passwordHash +refreshTokens'
  );
  // Same message for unknown e-mail and wrong password — no account enumeration.
  const invalid = ApiError.unauthorized('Incorrect email or password');
  if (!user) throw invalid;

  const matches = await user.verifyPassword(password);
  if (!matches) throw invalid;

  if (user.isBlocked()) {
    throw ApiError.forbidden(
      user.accountStatus === 'BANNED'
        ? 'This account has been banned.'
        : `This account is suspended${
            user.moderation?.suspendedUntil ? ` until ${user.moderation.suspendedUntil.toDateString()}` : ''
          }.`
    );
  }

  user.lastActiveAt = new Date();
  const tokens = await issueTokens(user, { userAgent });
  const profile = await StudentProfile.findOne({ user: user._id });
  await user.populate('college', 'name slug city state');
  return { user: publicUser(user, profile), ...tokens };
}

/** Rotate a refresh token: the presented token is invalidated on use. */
async function refresh({ refreshToken, userAgent }) {
  if (!refreshToken) throw ApiError.unauthorized('No session to refresh');

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw ApiError.unauthorized('Your session expired, please sign in again');
  }

  const user = await User.findById(payload.sub).select('+refreshTokens');
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  const presented = hashToken(refreshToken);
  const known = (user.refreshTokens || []).some(
    (s) => s.tokenHash === presented && s.expiresAt > new Date()
  );
  if (!known) {
    // Token reuse: assume compromise and drop every session.
    user.refreshTokens = [];
    await user.save();
    throw ApiError.unauthorized('Session no longer valid, please sign in again');
  }

  user.refreshTokens = user.refreshTokens.filter((s) => s.tokenHash !== presented);
  const tokens = await issueTokens(user, { userAgent });
  const profile = await StudentProfile.findOne({ user: user._id });
  await user.populate('college', 'name slug city state');
  return { user: publicUser(user, profile), ...tokens };
}

async function logout({ userId, refreshToken, all = false }) {
  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) return { ok: true };
  if (all || !refreshToken) user.refreshTokens = [];
  else {
    const presented = hashToken(refreshToken);
    user.refreshTokens = (user.refreshTokens || []).filter((s) => s.tokenHash !== presented);
  }
  await user.save();
  return { ok: true };
}

/** (Re)send a college-email verification code. */
async function sendVerificationCode(userId) {
  const user = await User.findById(userId)
    .select('+emailVerification')
    .populate('college', 'name emailDomains verificationEnabled');
  if (!user) throw ApiError.notFound('Account not found');
  if (user.isVerified) return { alreadyVerified: true };

  const domain = user.email.split('@')[1];
  if (!user.college?.emailDomains?.includes(domain)) {
    throw ApiError.badRequest(
      'Your email domain does not match your college. Student-ID verification is coming soon — ask an admin to verify you manually.'
    );
  }

  const last = user.emailVerification?.lastSentAt?.getTime() || 0;
  if (Date.now() - last < 60_000) {
    throw ApiError.tooMany('A code was just sent. Please wait a minute before requesting another.');
  }

  const code = numericCode();
  user.emailVerification = {
    codeHash: hashToken(code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    attempts: 0,
    lastSentAt: new Date(),
  };
  await user.save();
  logger.info(`Verification code for ${user.email}: ${code}`);

  return {
    sent: true,
    expiresInMinutes: CODE_TTL_MS / 60000,
    devCode: env.isProd ? undefined : code,
  };
}

async function confirmVerification(userId, code) {
  const user = await User.findById(userId).select('+emailVerification');
  if (!user) throw ApiError.notFound('Account not found');
  if (user.isVerified) return { verified: true };

  const record = user.emailVerification;
  if (!record?.codeHash) throw ApiError.badRequest('Request a verification code first');
  if (record.expiresAt < new Date()) throw ApiError.badRequest('That code expired — request a new one');
  if ((record.attempts || 0) >= MAX_CODE_ATTEMPTS) {
    throw ApiError.tooMany('Too many incorrect attempts. Request a new code.');
  }

  if (hashToken(String(code)) !== record.codeHash) {
    user.emailVerification.attempts = (record.attempts || 0) + 1;
    await user.save();
    throw ApiError.badRequest('That code is not correct');
  }

  user.isVerified = true;
  user.verifiedAt = new Date();
  user.verificationMethod = VERIFICATION_METHODS.COLLEGE_EMAIL;
  user.emailVerification = undefined;
  await user.save();

  await College.updateOne({ _id: user.college }, { $inc: { 'stats.verifiedCount': 1 } });
  await notificationService.notify(user._id, NOTIFICATION_TYPES.VERIFICATION, {
    verified: true,
    body: 'Your student status is verified. You can now publish services and post jobs.',
  });

  return { verified: true };
}

async function changePassword(userId, { currentPassword, newPassword, userAgent }) {
  const user = await User.findById(userId).select('+passwordHash +refreshTokens');
  if (!user) throw ApiError.notFound('Account not found');
  if (!(await user.verifyPassword(currentPassword))) {
    throw ApiError.badRequest('Your current password is not correct');
  }
  user.passwordHash = await User.hashPassword(newPassword);
  // Changing a password ends every other session.
  user.refreshTokens = [];
  await user.save();
  // Then re-issue a pair for *this* device, so the student who just changed
  // their password is not the one person signed out by it.
  const tokens = await issueTokens(user, { userAgent });
  return { ok: true, ...tokens };
}

async function me(userId) {
  const user = await User.findById(userId).populate('college', 'name slug city state');
  if (!user) throw ApiError.notFound('Account not found');
  const profile = await StudentProfile.findOne({ user: userId });
  return publicUser(user, profile);
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  sendVerificationCode,
  confirmVerification,
  changePassword,
  me,
  publicUser,
  issueTokens,
};
