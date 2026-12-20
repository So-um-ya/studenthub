'use strict';

/**
 * Controller barrel, so routes read `c.service.listServices` instead of a dozen
 * relative requires per file.
 */

module.exports = {
  auth: require('./authController'),
  profile: require('./profileController'),
  taxonomy: require('./taxonomyController'),
  service: require('./serviceController'),
  job: require('./jobController'),
  request: require('./requestController'),
  message: require('./messageController'),
  review: require('./reviewController'),
  payment: require('./paymentController'),
  notification: require('./notificationController'),
  search: require('./searchController'),
  recommendation: require('./recommendationController'),
  report: require('./reportController'),
  admin: require('./adminController'),
  system: require('./systemController'),
};
