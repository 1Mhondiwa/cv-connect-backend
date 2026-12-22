const db = require('../config/database');
const logger = require('./logger');
const { emitToUsers } = require('./liveEvents');

async function logActivity({ user_id, role, activity_type, status = 'Completed', details = null }) {
  try {
    // Insert activity into database
    const result = await db.query(
      `INSERT INTO "Activity" (user_id, role, activity_type, status, details)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING activity_id, activity_date`,
      [user_id, role, activity_type, status, details]
    );

    // Get the inserted activity data
    const activity = result.rows[0];
    
    emitToUsers([user_id], 'new_activity', { ...activity, activity_type, status, details });

    return activity;
  } catch (error) {
    logger.error('Error logging activity:', error);
    throw error;
  }
}

module.exports = { logActivity }; 