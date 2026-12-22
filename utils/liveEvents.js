// utils/liveEvents.js
// Pushes an event to every device a user has connected. Routes call this after
// saving, so the database stays the only source of truth and a missed push
// costs nothing but a refresh.
const logger = require('./logger');

const userRoom = (userId) => `user_${userId}`;

const emitToUsers = (userIds, event, payload) => {
  if (!global.io) return;
  try {
    global.io.to([...new Set(userIds)].map(userRoom)).emit(event, payload);
  } catch (error) {
    logger.error(`Could not push ${event}:`, error);
  }
};

module.exports = { emitToUsers, userRoom };
