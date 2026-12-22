module.exports = {
  setupFiles: ['./tests/helpers/env.js'],
  maxWorkers: '50%',
  testTimeout: 20_000,
  collectCoverageFrom: ['src/**/*.js', '!src/server.js']
};
