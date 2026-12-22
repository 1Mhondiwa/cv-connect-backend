const db = require('../config/database');
const logger = require('../utils/logger');

// Adds a line to someone's history. The history is a courtesy, so a failure
// here never undoes the thing that was done.
const record = async (user, type, details = null, status = 'Completed') => {
  try {
    await db.query(
      'INSERT INTO activities (user_id, activity_type, details, status) VALUES ($1, $2, $3, $4)',
      [user.user_id, type, details, status]
    );
  } catch (error) {
    logger.error(`Could not record "${type}":`, error);
  }
};

const listRecent = async (userId) => {
  const { rows } = await db.query(
    `SELECT activity_id, activity_date, activity_type, status, details
     FROM activities WHERE user_id = $1 ORDER BY activity_date DESC LIMIT 10`,
    [userId]
  );
  return rows;
};

module.exports = { record, listRecent };
