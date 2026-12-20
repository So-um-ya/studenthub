'use strict';

const {
  z,
  objectId,
  text,
  optionalText,
  money,
  slotEnum,
  pageQuery,
  idParam,
  futureDate,
} = require('./common');
const { REQUEST_STATUS } = require('../config/constants');

/**
 * Service requests — the contract between two students (spec §16).
 *
 * `source` and `matchScore` are accepted so the funnel can be measured: they
 * record that this request came from an AI search result and what the ranker
 * scored at the time. They are analytics, never authorisation — nothing about
 * the request's behaviour depends on them.
 */

const createRequest = z.object({
  serviceId: objectId,
  message: text(10, 2000),
  preferredDate: futureDate.optional(),
  preferredTime: slotEnum.optional(),
  /** Counter-offer on a NEGOTIABLE service; ignored for FIXED pricing. */
  proposedPrice: money.optional(),
  source: z.enum(['AI_SEARCH', 'BROWSE', 'RECOMMENDATION', 'DIRECT']).optional(),
  matchScore: z.number().min(0).max(1).optional(),
});

/** The job-side entry point: the owner accepts an application. */
const createFromApplication = z.object({
  applicationId: objectId,
  note: optionalText(500),
});

const listRequests = pageQuery(15, 50).extend({
  /** Which side of the contract you are asking about. */
  role: z.enum(['CUSTOMER', 'WORKER']).optional(),
  status: z.enum(Object.values(REQUEST_STATUS)).optional(),
  active: z.enum(['true', 'false']).optional(),
});

const roleQuery = z.object({ role: z.enum(['CUSTOMER', 'WORKER']).optional() });

const noteBody = z.object({ note: optionalText(500) });
const reasonBody = z.object({ reason: optionalText(500) });

/** A dispute needs a stated reason — it puts a payment on hold. */
const disputeBody = z.object({ reason: text(20, 1000) });

module.exports = {
  createRequest: { body: createRequest },
  createFromApplication: { body: createFromApplication },
  listRequests: { query: listRequests },
  getRequest: { params: idParam, query: roleQuery },
  accept: { params: idParam, body: noteBody },
  reject: { params: idParam, body: reasonBody },
  start: { params: idParam },
  deliver: { params: idParam, body: noteBody },
  complete: { params: idParam, query: roleQuery },
  cancel: { params: idParam, body: reasonBody },
  dispute: { params: idParam, body: disputeBody },
};
