const db = require('../config/database');
const { notFound } = require('../utils/errors');
const { emitToUsers } = require('../utils/liveEvents');

const notify = async (userId, { type, title, message, data }) => {
  const { rows: [notification] } = await db.query(
    `INSERT INTO notifications (user_id, notification_type, title, message, data) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [userId, type, title, message, JSON.stringify(data)]
  );
  emitToUsers([userId], 'notification', { type: 'interview_notification', notification });
};

const listForUser = async (userId, limit) => {
  const { rows } = await db.query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [userId, limit]
  );
  return rows;
};

const markRead = async (userId, notificationId) => {
  const { rowCount } = await db.query(
    'UPDATE notifications SET is_read = TRUE WHERE notification_id = $1 AND user_id = $2',
    [notificationId, userId]
  );
  if (rowCount === 0) throw notFound('Notification not found');
};

module.exports = { notify, listForUser, markRead };
