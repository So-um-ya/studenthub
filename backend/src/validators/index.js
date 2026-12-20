'use strict';

/**
 * One import surface for every request schema.
 *
 * Routes read like `validate(v.auth.login)` — the schema lives next to its
 * siblings, and a controller can never accidentally be wired to the wrong shape
 * because the name says which endpoint it belongs to.
 */

module.exports = {
  common: require('./common'),
  auth: require('./authValidators'),
  profile: require('./profileValidators'),
  taxonomy: require('./taxonomyValidators'),
  service: require('./serviceValidators'),
  job: require('./jobValidators'),
  request: require('./requestValidators'),
  engagement: require('./engagementValidators'),
  search: require('./searchValidators'),
  moderation: require('./moderationValidators'),
};
