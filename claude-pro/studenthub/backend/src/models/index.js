'use strict';

/**
 * Single import surface for every model. Requiring this file guarantees all
 * schemas are registered before any populate() call runs.
 */
module.exports = {
  College: require('./College'),
  Category: require('./Category'),
  Skill: require('./Skill'),
  User: require('./User'),
  StudentProfile: require('./StudentProfile'),
  Service: require('./Service'),
  JobPost: require('./JobPost'),
  JobApplication: require('./JobApplication'),
  ServiceRequest: require('./ServiceRequest'),
  Conversation: require('./Conversation'),
  Message: require('./Message'),
  Review: require('./Review'),
  Rating: require('./Rating'),
  Payment: require('./Payment'),
  Notification: require('./Notification'),
  Report: require('./Report'),
  SearchLog: require('./SearchLog'),
  ViewEvent: require('./ViewEvent'),
  SavedWorker: require('./SavedWorker'),
};
