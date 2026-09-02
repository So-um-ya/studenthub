'use strict';

const { Router } = require('express');

const systemRoutes = require('./systemRoutes');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const { colleges, categories, skills } = require('./taxonomyRoutes');
const serviceRoutes = require('./serviceRoutes');
const { jobs, applications } = require('./jobRoutes');
const requestRoutes = require('./requestRoutes');
const messageRoutes = require('./messageRoutes');
const reviewRoutes = require('./reviewRoutes');
const paymentRoutes = require('./paymentRoutes');
const notificationRoutes = require('./notificationRoutes');
const searchRoutes = require('./searchRoutes');
const recommendationRoutes = require('./recommendationRoutes');
const reportRoutes = require('./reportRoutes');
const adminRoutes = require('./adminRoutes');

/**
 * The API surface, mounted under `/api` (spec §22).
 *
 * Nouns, not roles. There is no `/api/buyer` or `/api/seller` anywhere in this
 * tree, because a student is both: the same account posts a job in the morning and
 * applies to one in the afternoon. Authorisation is decided per document — are you
 * this request's customer, this listing's owner — not by which URL you arrived
 * through.
 *
 * This file is only a map. Every route's guards, limits and validation live in its
 * own router, so adding an endpoint means touching one file rather than reasoning
 * about a middleware stack assembled in three places.
 *
 * A future React Native client mounts exactly this surface; nothing here knows
 * that the first caller happens to be React.
 */

const router = Router();

router.use('/', systemRoutes);

router.use('/auth', authRoutes);
router.use('/users', userRoutes);

/* The shared vocabulary: readable by anyone, writable by admins. */
router.use('/colleges', colleges);
router.use('/categories', categories);
router.use('/skills', skills);

/* The two marketplaces. */
router.use('/services', serviceRoutes);
router.use('/jobs', jobs);
router.use('/applications', applications);

/* What happens after a match: the request, the chat, the money, the review. */
router.use('/requests', requestRoutes);
router.use('/messages', messageRoutes);
router.use('/payments', paymentRoutes);
router.use('/reviews', reviewRoutes);
router.use('/notifications', notificationRoutes);

/* Discovery. */
router.use('/search', searchRoutes);
router.use('/recommendations', recommendationRoutes);

/* Trust and safety. */
router.use('/reports', reportRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
