const db = require('../config/database');

// Counts a page view. Nothing here says who the visitor is.
const record = async ({ session_id, device_type, page_visited, referrer }) => {
  await db.query('INSERT INTO visits (session_id, device_type, page_visited, referrer) VALUES ($1, $2, $3, $4)', [
    session_id, device_type, page_visited, referrer
  ]);
};

module.exports = { record };
