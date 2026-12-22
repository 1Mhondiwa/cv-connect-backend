const db = require('../config/database');
const { completeExpired } = require('../services/hires');

// Rows that several servers shared for a moment and nobody needs any more
const clearLeftovers = () =>
  Promise.all([
    db.query(`DELETE FROM live_events WHERE created_at < NOW() - INTERVAL '1 hour'`),
    db.query(`DELETE FROM call_members WHERE joined_at < NOW() - INTERVAL '1 day'`),
    db.query('DELETE FROM rate_limits WHERE resets_at < NOW()')
  ]);

const runNightly = async () => {
  await completeExpired();
  await clearLeftovers();
};

module.exports = { runNightly };
