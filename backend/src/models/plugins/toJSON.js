'use strict';

/**
 * Mongoose plugin: consistent JSON serialisation for API responses.
 * - exposes `id` instead of `_id`
 * - removes `__v` and any field flagged with `private: true` in the schema
 */
function toJSONPlugin(schema) {
  const transform = (doc, ret) => {
    ret.id = ret._id ? String(ret._id) : undefined;
    delete ret._id;
    delete ret.__v;

    for (const [path, def] of Object.entries(schema.paths)) {
      if (def.options && def.options.private) {
        deletePath(ret, path.split('.'));
      }
    }
    return ret;
  };

  schema.set('toJSON', { virtuals: true, versionKey: false, transform });
  schema.set('toObject', { virtuals: true, versionKey: false });
}

function deletePath(obj, parts) {
  if (!obj || typeof obj !== 'object') return;
  const [head, ...rest] = parts;
  if (!rest.length) {
    delete obj[head];
    return;
  }
  deletePath(obj[head], rest);
}

module.exports = toJSONPlugin;
