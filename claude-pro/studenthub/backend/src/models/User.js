'use strict';

const { Schema, model } = require('mongoose');
const bcrypt = require('bcryptjs');
const toJSON = require('./plugins/toJSON');
const {
  ROLES,
  VERIFICATION_METHODS,
  ACCOUNT_STATUS,
} = require('../config/constants');

const SALT_ROUNDS = 10;

const userSchema = new Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 80 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 160,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    // `private: true` keeps the hash out of every serialised response.
    passwordHash: { type: String, required: true, select: false, private: true },

    role: { type: String, enum: Object.values(ROLES), default: ROLES.STUDENT, index: true },

    college: { type: Schema.Types.ObjectId, ref: 'College', index: true },
    department: { type: String, trim: true, maxlength: 100 },
    year: { type: Number, min: 1, max: 6 },

    avatarUrl: { type: String, trim: true, maxlength: 500 },

    isVerified: { type: Boolean, default: false, index: true },
    verificationMethod: {
      type: String,
      enum: Object.values(VERIFICATION_METHODS),
      default: VERIFICATION_METHODS.NONE,
    },
    verifiedAt: { type: Date, default: null },
    /** Hashed code + expiry for college-email verification. */
    emailVerification: {
      codeHash: { type: String, select: false, private: true },
      expiresAt: { type: Date, select: false, private: true },
      attempts: { type: Number, default: 0, select: false, private: true },
      lastSentAt: { type: Date, select: false, private: true },
    },

    accountStatus: {
      type: String,
      enum: Object.values(ACCOUNT_STATUS),
      default: ACCOUNT_STATUS.ACTIVE,
      index: true,
    },
    moderation: {
      warnings: { type: Number, default: 0, min: 0 },
      suspendedUntil: { type: Date, default: null },
      lastActionReason: { type: String, trim: true, maxlength: 300 },
    },

    settings: {
      theme: { type: String, enum: ['light', 'dark', 'system'], default: 'system' },
      notifyOnMessage: { type: Boolean, default: true },
      notifyOnRequest: { type: Boolean, default: true },
      showInSearch: { type: Boolean, default: true },
    },

    /** Hashed refresh tokens — supports multi-device sessions + revocation. */
    refreshTokens: {
      type: [
        new Schema(
          {
            tokenHash: { type: String, required: true },
            createdAt: { type: Date, default: Date.now },
            expiresAt: { type: Date, required: true },
            userAgent: { type: String, maxlength: 200 },
          },
          { _id: false }
        ),
      ],
      default: [],
      select: false,
      private: true,
    },

    lastActiveAt: { type: Date, default: Date.now, index: true },
    isOnline: { type: Boolean, default: false },

    /** Seeded demo accounts are flagged so they can be excluded or labelled. */
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

userSchema.plugin(toJSON);

userSchema.index({ name: 'text', email: 'text' });
userSchema.index({ college: 1, isVerified: 1, accountStatus: 1 });
userSchema.index({ createdAt: -1 });

userSchema.virtual('profile', {
  ref: 'StudentProfile',
  localField: '_id',
  foreignField: 'user',
  justOne: true,
});

/** Hash a plaintext password. */
userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
};

/** Constant-time-ish comparison via bcrypt. */
userSchema.methods.verifyPassword = function verifyPassword(plain) {
  if (!this.passwordHash) return Promise.resolve(false);
  return bcrypt.compare(plain, this.passwordHash);
};

/** True when the account may not currently transact. */
userSchema.methods.isBlocked = function isBlocked() {
  if (this.accountStatus === ACCOUNT_STATUS.BANNED) return true;
  if (this.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
    const until = this.moderation?.suspendedUntil;
    return !until || until > new Date();
  }
  return false;
};

userSchema.pre('save', async function hashIfNeeded(next) {
  if (this.isModified('passwordHash') && this.passwordHash && !this.passwordHash.startsWith('$2')) {
    this.passwordHash = await bcrypt.hash(this.passwordHash, SALT_ROUNDS);
  }
  next();
});

module.exports = model('User', userSchema);
