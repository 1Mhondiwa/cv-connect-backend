// The settings every test runs with, whatever is in .env
const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/cv_connect_test');

// The tests empty the database, so they only accept one that is meant for it.
if (!url.pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must point at a database whose name ends in _test');
}
// Test files run side by side, each worker with a database of its own.
url.pathname += `_${process.env.JEST_WORKER_ID}`;

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: url.href,
  // Test data may be lost in a power cut, so nothing waits for the disk
  PGOPTIONS: '-c synchronous_commit=off',
  JWT_SECRET: 'test-secret',
  JWT_EXPIRES_IN: '1h',
  CLIENT_URL: 'http://localhost:3000',
  ADMIN_SECRET_KEY: 'admin-key-for-tests',
  ECS_EMPLOYEE_SECRET_KEY: 'employee-key-for-tests',
  CRON_SECRET: 'cron-key-for-tests',
  DEMO_DATA: 'false',
  LOG_LEVEL: 'error',
  RESEND_API_KEY: ''
});
