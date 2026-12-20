'use strict';

const { z, objectId, text, optionalText } = require('./common');

/**
 * Auth payloads (spec §9).
 *
 * The e-mail rule is deliberately permissive about the domain: verification is
 * a *separate* step that checks the address against `College.emailDomains`, so
 * rejecting unknown domains here would lock out students whose college has not
 * been added yet. They register, then verify.
 */

/**
 * Password policy. Long-but-simple beats short-but-cryptic, so the floor is
 * length with a light mixed-content requirement rather than a symbol maze.
 */
const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'That password is too long')
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number');

const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(160);

const register = z
  .object({
    name: text(2, 80),
    email,
    password,
    /** Either pick a known college, or name one so an admin can add it. */
    collegeId: objectId.optional(),
    collegeName: optionalText(160),
    department: optionalText(100),
    year: z.number().int().min(1).max(6).optional(),
  })
  .refine((v) => Boolean(v.collegeId || v.collegeName), {
    message: 'Choose your college',
    path: ['collegeId'],
  });

const login = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
});

/**
 * The refresh token normally travels in an httpOnly cookie. The body field is
 * the fallback for non-browser clients (the future React Native app), which
 * cannot use cookies — it is optional on purpose.
 */
const refresh = z.object({
  refreshToken: z.string().min(10).max(1000).optional(),
});

const logout = z.object({
  /** `all: true` ends every session — used by "sign out everywhere". */
  all: z.boolean().optional().default(false),
});

const confirmVerification = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your college email'),
});

const changePassword = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword: password,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Your new password must be different',
    path: ['newPassword'],
  });

module.exports = {
  register: { body: register },
  login: { body: login },
  refresh: { body: refresh },
  logout: { body: logout },
  confirmVerification: { body: confirmVerification },
  changePassword: { body: changePassword },
};
