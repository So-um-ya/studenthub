'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { requireVerified } = require('../middleware/authorize');
const { writeLimiter, searchLimiter } = require('../middleware/rateLimit');
const { uploadAttachments } = require('../middleware/upload');

/**
 * `/api/jobs` and `/api/applications` — the job marketplace (spec §15).
 *
 * `GET /jobs/:id/recommendations` is the job-post mirror of the search bar: the
 * same candidate generation, the same ranking, the same grounded reasons, seeded
 * from the job document instead of a typed sentence. It carries `searchLimiter`
 * because it costs the same as a search.
 *
 * Applications get their own mount rather than living under
 * `/jobs/:jobId/applications/:id`: after they exist, every action on one
 * (shortlist, accept, reject, withdraw) is about the application, and the job id
 * in the path would be redundant state the server has to re-verify.
 */

const jobs = Router();

jobs.get('/', optionalAuth, validate(v.job.listJobs), c.job.listJobs);
jobs.get('/mine', authenticate, validate(v.job.listMyJobs), c.job.listMyJobs);
/** Jobs this student applied to, with their own application status attached. */
jobs.get('/applied', authenticate, validate(v.job.listMyJobs), c.job.listAppliedJobs);

jobs.post('/', authenticate, requireVerified, writeLimiter, validate(v.job.createJob), c.job.createJob);
jobs.post('/attachments', authenticate, requireVerified, uploadAttachments, c.job.uploadJobAttachments);

jobs.get('/:id', optionalAuth, validate(v.job.getJob), c.job.getJob);
jobs.patch('/:id', authenticate, validate(v.job.updateJob), c.job.updateJob);
jobs.post('/:id/close', authenticate, validate(v.job.closeJob), c.job.closeJob);
jobs.post('/:id/reopen', authenticate, validate(v.job.reopenJob), c.job.reopenJob);

/** "Who fits this job?" — AI ranking over real applicants-in-waiting. */
jobs.get(
  '/:id/recommendations',
  authenticate,
  searchLimiter,
  validate(v.search.recommendForJob),
  c.job.recommendWorkers
);

jobs.post(
  '/:id/applications',
  authenticate,
  requireVerified,
  writeLimiter,
  validate(v.job.applyToJob),
  c.job.applyToJob
);
jobs.get('/:id/applications', authenticate, validate(v.job.listJobApplications), c.job.listJobApplications);

const applications = Router();

applications.get('/', authenticate, validate(v.job.listMyApplications), c.job.listMyApplications);
applications.get('/:id', authenticate, validate(v.job.applicationId), c.job.getApplication);
applications.post(
  '/:id/shortlist',
  authenticate,
  validate(v.job.applicationDecision),
  c.job.shortlistApplication
);
/**
 * Hiring an applicant is the transition that creates the request, its escrow
 * payment and its conversation in one step — hence the write limiter and the
 * request-shaped body.
 */
applications.post(
  '/:id/accept',
  authenticate,
  requireVerified,
  writeLimiter,
  validate({ ...v.request.createFromApplication, params: v.common.idParam }),
  c.job.acceptApplication
);
applications.post('/:id/reject', authenticate, validate(v.job.applicationDecision), c.job.rejectApplication);
applications.post('/:id/withdraw', authenticate, validate(v.job.applicationId), c.job.withdrawApplication);

module.exports = { jobs, applications };
