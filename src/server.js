// Runs the API as one long-lived process, on a laptop or in Docker.
const cron = require('node-cron');
const { io, server } = require('./httpServer');
const { pool } = require('./config/database');
const { runNightly } = require('./jobs/nightly');
const logger = require('./utils/logger');

const port = process.env.PORT || 5000;
server.listen(port, () => logger.info(`CV Connect API is listening on port ${port}`));

const tidyUp = () => runNightly().catch((error) => logger.error('The nightly job failed:', error));
tidyUp();
const nightly = cron.schedule('5 0 * * *', tidyUp, { timezone: 'UTC' });

// Lets requests that already started finish before the process ends.
const shutDown = async () => {
  logger.info('Shutting down');
  nightly.stop();
  await io.close();
  await pool.end();
  process.exit(0);
};

// Hosts stop a server with SIGTERM, a terminal does it with SIGINT.
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
