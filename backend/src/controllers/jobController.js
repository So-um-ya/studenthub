'use strict';

const jobService = require('../services/jobService');
const applicationService = require('../services/applicationService');
const searchService = require('../services/searchService');
const requestService = require('../services/requestService');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created, paginated } = require('../utils/apiResponse');
const { toAttachment } = require('../middleware/upload');

/**
 * Job marketplace and applications (spec §15).
 *
 * The interesting endpoint here is `recommendWorkers`: a job owner can ask the
 * search pipeline "who on this platform fits my job post?" It runs the same
 * candidate-generation and ranking code as the search bar, seeded from the job
 * document instead of a typed sentence — so the recommendations are the same
 * real students, scored the same way, with the same grounded reasons.
 */

/* ---------------------------------- jobs ---------------------------------- */

const createJob = asyncHandler(async (req, res) =>
  created(res, await jobService.create(req.userId, req.body), 'Job posted')
);

const updateJob = asyncHandler(async (req, res) =>
  ok(res, await jobService.update(req.userId, req.params.id, req.body), { message: 'Job updated' })
);

const getJob = asyncHandler(async (req, res) =>
  ok(res, await jobService.getById(req.params.id, { viewerId: req.userId }))
);

const listJobs = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await jobService.list(req.query, { viewer: req.user });
  return paginated(res, items, { page, limit, total });
});

const listMyJobs = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await jobService.listMine(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

/** Jobs this student has applied to, with their application status attached. */
const listAppliedJobs = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await jobService.listApplied(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

const closeJob = asyncHandler(async (req, res) =>
  ok(res, await jobService.close(req.userId, req.params.id, req.body), { message: 'Job closed' })
);

const reopenJob = asyncHandler(async (req, res) =>
  ok(res, await jobService.reopen(req.userId, req.params.id), { message: 'Job reopened' })
);

/** AI-assisted shortlist for one job post — real candidates only. */
const recommendWorkers = asyncHandler(async (req, res) =>
  ok(res, await searchService.recommendForJob(req.userId, req.params.id, { limit: req.query.limit }))
);

const uploadJobAttachments = asyncHandler(async (req, res) =>
  ok(res, { files: (req.files || []).map(toAttachment) }, { message: 'Files attached' })
);

/* ------------------------------ applications ------------------------------ */

const applyToJob = asyncHandler(async (req, res) =>
  created(res, await applicationService.apply(req.userId, req.params.id, req.body), 'Application sent')
);

/** Only the job owner may read the applicant list. */
const listJobApplications = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await applicationService.listForJob(
    req.userId,
    req.params.id,
    req.query
  );
  return paginated(res, items, { page, limit, total });
});

const listMyApplications = asyncHandler(async (req, res) => {
  const { items, total, page, limit } = await applicationService.listMine(req.userId, req.query);
  return paginated(res, items, { page, limit, total });
});

const getApplication = asyncHandler(async (req, res) =>
  ok(res, await applicationService.getById(req.params.id, req.userId))
);

const shortlistApplication = asyncHandler(async (req, res) =>
  ok(res, await applicationService.shortlist(req.userId, req.params.id, req.body), {
    message: 'Applicant shortlisted',
  })
);

/**
 * Accepting an application is what turns a job post into a contract: the
 * request, its escrow payment and its conversation are all created by
 * `requestService.createFromApplication` in one transition.
 */
const acceptApplication = asyncHandler(async (req, res) =>
  created(
    res,
    await requestService.createFromApplication(req.userId, req.params.id, req.body),
    'Applicant hired — the work request is open'
  )
);

const rejectApplication = asyncHandler(async (req, res) =>
  ok(res, await applicationService.reject(req.userId, req.params.id, req.body), {
    message: 'Application declined',
  })
);

const withdrawApplication = asyncHandler(async (req, res) =>
  ok(res, await applicationService.withdraw(req.userId, req.params.id), {
    message: 'Application withdrawn',
  })
);

module.exports = {
  createJob,
  updateJob,
  getJob,
  listJobs,
  listMyJobs,
  listAppliedJobs,
  closeJob,
  reopenJob,
  recommendWorkers,
  uploadJobAttachments,
  applyToJob,
  listJobApplications,
  listMyApplications,
  getApplication,
  shortlistApplication,
  acceptApplication,
  rejectApplication,
  withdrawApplication,
};
