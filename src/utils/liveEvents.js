// Pushes an event to every device a user has connected. Services call this
// after saving, so the database stays the only source of truth and a missed
// push costs nothing but a refresh.
const logger = require('./logger');

let io = null;

const setLiveServer = (server) => {
  io = server;
};

const userRoom = (userId) => `user_${userId}`;

const emitToUsers = (userIds, event, payload) => {
  try {
    io?.to([...new Set(userIds)].map(userRoom)).emit(event, payload);
  } catch (error) {
    logger.error(`Could not push ${event}:`, error);
  }
};

module.exports = { setLiveServer, emitToUsers, userRoom };
