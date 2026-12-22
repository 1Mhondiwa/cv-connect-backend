const http = require('http');
const { pool, testConnection } = require('./config/database');
const logger = require('./utils/logger');
const { app } = require('./app');
const { attachRealtime } = require('./realtime');

const scheduledNotificationProcessor = require('./services/scheduledNotificationProcessor');
const contractScheduler = require('./services/contractScheduler');

const server = http.createServer(app);

attachRealtime(server);

// Start the server
const PORT = process.env.PORT || 5000;

// Test database connection before starting server (but don't fail)
(async () => {
  const dbConnected = await testConnection();

  // Start server regardless of database connection
  server.listen(PORT, () => {
    logger.production(`Server running on port ${PORT}`);
    logger.production(`Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.production(`Database status: ${dbConnected ? '✅ Connected' : '❌ Disconnected (will retry)'}`);
  });

  // A sleeping free server misses the nightly run, so catch up on start
  if (dbConnected) await contractScheduler.runNow();
})();

// Start scheduled notification processor
scheduledNotificationProcessor.start();

// Start contract expiration scheduler
contractScheduler.start();

// Handle graceful shutdown
const shutDown = async () => {
  logger.production('Gracefully shutting down...');

  // Stop scheduled notification processor
  scheduledNotificationProcessor.stop();

  // Stop contract expiration scheduler
  contractScheduler.stop();

  // Close the database pool
  await pool.end();
  logger.production('Database pool closed.');
  // Close the server
  server.close(() => {
    logger.production('Server closed.');
    process.exit(0);
  });
};

// Hosts stop a server with SIGTERM, a terminal does it with SIGINT
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
