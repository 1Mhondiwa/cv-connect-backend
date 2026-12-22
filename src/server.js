const http = require('http');
const { checkEnv } = require('./config/env');

checkEnv();

const { app } = require('./app');
const { pool } = require('./config/database');
const { startContractJob } = require('./jobs/contracts');
const { attachRealtime } = require('./realtime');
const { seedDemo } = require('./services/demo');
const logger = require('./utils/logger');

const server = http.createServer(app);
const io = attachRealtime(server);

const port = process.env.PORT || 5000;
server.listen(port, () => logger.info(`CV Connect API is listening on port ${port}`));

const contractJob = startContractJob();
if (process.env.DEMO_DATA === 'true') {
  seedDemo().catch((error) => logger.error('Could not prepare the demo data:', error));
}

// Lets requests that already started finish before the process ends.
const shutDown = async () => {
  logger.info('Shutting down');
  contractJob.stop();
  await io.close();
  await pool.end();
  process.exit(0);
};

// Hosts stop a server with SIGTERM, a terminal does it with SIGINT.
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
