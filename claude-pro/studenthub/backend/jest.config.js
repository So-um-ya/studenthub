/** Jest configuration for the StudentHub backend test-suite. */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  collectCoverageFrom: ['src/**/*.js', '!src/seed/**'],
  testTimeout: 30000,
  verbose: false,
  clearMocks: true,
};
