'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');

/**
 * `/api/auth` — the only routes that touch credentials.
 *
 * `authLimiter` counts failures only (`skipSuccessfulRequests`), so a student
 * mistyping their password twice is unaffected while a script grinding through
 * a wordlist runs out of attempts. It is applied to verification too, because a
 * six-digit code is guessable if you are allowed unlimited guesses.
 *
 * `/logout` uses `optionalAuth`: a client whose access token has already expired
 * must still be able to clear its refresh cookie.
 */

const router = Router();

router.post('/register', authLimiter, validate(v.auth.register), c.auth.register);
router.post('/login', authLimiter, validate(v.auth.login), c.auth.login);
router.post('/refresh', validate(v.auth.refresh), c.auth.refresh);
router.post('/logout', optionalAuth, validate(v.auth.logout), c.auth.logout);

router.get('/me', authenticate, c.auth.me);
router.post('/password', authenticate, authLimiter, validate(v.auth.changePassword), c.auth.changePassword);

router.post('/verification/send', authenticate, authLimiter, c.auth.sendVerification);
router.post(
  '/verification/confirm',
  authenticate,
  authLimiter,
  validate(v.auth.confirmVerification),
  c.auth.confirmVerification
);

module.exports = router;
