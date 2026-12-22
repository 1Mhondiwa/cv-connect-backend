const cron = require('node-cron');
const { completeExpired } = require('../services/hires');
const logger = require('../utils/logger');

const run = () => completeExpired().catch((error) => logger.error('Could not complete ended contracts:', error));

// Every night, and right away: a sleeping free server misses the night.
const startContractJob = () => {
  run();
  return cron.schedule('5 0 * * *', run, { timezone: 'UTC' });
};

module.exports = { startContractJob };
