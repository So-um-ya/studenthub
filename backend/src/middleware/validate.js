'use strict';

const { ZodError } = require('zod');
const ApiError = require('../utils/ApiError');

/**
 * Validate and coerce `body`, `query` and `params` against Zod schemas.
 * The parsed (typed, defaulted, stripped) result replaces the raw input, so
 * controllers never see unvalidated fields.
 *
 * @param {{body?:import('zod').ZodTypeAny, query?:import('zod').ZodTypeAny, params?:import('zod').ZodTypeAny}} schemas
 */
function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      for (const key of ['params', 'query', 'body']) {
        const schema = schemas[key];
        if (!schema) continue;
        const parsed = schema.parse(req[key] ?? {});
        if (key === 'query') {
          // Express 4 exposes req.query as a getter on some versions — mutate in place.
          Object.keys(req.query).forEach((k) => delete req.query[k]);
          Object.assign(req.query, parsed);
        } else {
          req[key] = parsed;
        }
      }
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.issues.map((issue) => ({
          field: issue.path.join('.') || '(root)',
          message: issue.message,
          code: issue.code,
        }));
        return next(ApiError.unprocessable('Please check the highlighted fields', { details }));
      }
      return next(err);
    }
  };
}

module.exports = validate;
