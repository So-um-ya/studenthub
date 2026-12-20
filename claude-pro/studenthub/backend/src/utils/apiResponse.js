'use strict';

/**
 * Uniform response envelope. Every endpoint answers with either
 * `{ success: true, data, ... }` or `{ success: false, message, ... }`.
 */

/** Send a success payload. */
function ok(res, data = null, { status = 200, message, meta } = {}) {
  const body = { success: true };
  if (message) body.message = message;
  if (data !== null && data !== undefined) body.data = data;
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}

/** Send a 201 for newly created resources. */
function created(res, data, message = 'Created') {
  return ok(res, data, { status: 201, message });
}

/** Send a paginated list with consistent meta. */
function paginated(res, items, { page, limit, total, ...extra }) {
  return res.status(200).json({
    success: true,
    data: items,
    meta: {
      page,
      limit,
      total,
      totalPages: limit > 0 ? Math.ceil(total / limit) : 0,
      hasMore: page * limit < total,
      ...extra,
    },
  });
}

/** Send a 204. */
function noContent(res) {
  return res.status(204).send();
}

module.exports = { ok, created, paginated, noContent };
