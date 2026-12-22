// realtime/index.js
// The live connection for messages, notifications and calls. Every socket signs
// in with the same token as the API, and the server decides which user it
// belongs to. Nothing a client sends can claim to be someone else.
const { Server } = require('socket.io');
const db = require('../config/database');
const logger = require('../utils/logger');
const { allowedOrigins } = require('../config/origins');
const { userFromToken } = require('../middleware/auth');
const { emitToUsers, userRoom } = require('../utils/liveEvents');
const { createCalls } = require('./calls');

const authenticateSocket = async (socket, next) => {
  try {
    const user = await userFromToken(socket.handshake.auth?.token);
    if (!user) return next(new Error('Authentication required'));
    socket.user = { user_id: user.user_id, user_type: user.user_type };
    return next();
  } catch (error) {
    logger.error('Socket authentication error:', error);
    return next(new Error('Server error'));
  }
};

// The other person in a conversation, or undefined if this user is not in it.
const findRecipient = async (conversationId, userId) => {
  const result = await db.query(
    `SELECT a.user_id AS associate_user_id, f.user_id AS freelancer_user_id
     FROM "Conversation" c
     JOIN "Associate" a ON c.associate_id = a.associate_id
     JOIN "Freelancer" f ON c.freelancer_id = f.freelancer_id
     WHERE c.conversation_id = $1`,
    [conversationId]
  );
  const conversation = result.rows[0];
  if (conversation?.associate_user_id === userId) return conversation.freelancer_user_id;
  if (conversation?.freelancer_user_id === userId) return conversation.associate_user_id;
  return undefined;
};

const registerTyping = (socket) => {
  const userId = socket.user.user_id;
  const recipients = new Map();

  socket.on('typing', async (data) => {
    const conversationId = Number(data?.conversation_id);
    if (!Number.isInteger(conversationId)) return;
    try {
      if (!recipients.has(conversationId)) {
        recipients.set(conversationId, await findRecipient(conversationId, userId));
      }
      const recipient = recipients.get(conversationId);
      if (!recipient) return;
      emitToUsers([recipient], 'user_typing', {
        conversation_id: conversationId,
        user_id: userId,
        typing: Boolean(data.typing)
      });
    } catch (error) {
      logger.error('Typing indicator error:', error);
    }
  });
};

const attachRealtime = (server) => {
  const io = new Server(server, {
    cors: { origin: allowedOrigins, methods: ['GET', 'POST'], credentials: true },
    maxHttpBufferSize: 1e5
  });
  const calls = createCalls(io);

  io.use(authenticateSocket);
  io.on('connection', (socket) => {
    logger.debug(`User ${socket.user.user_id} connected`);
    socket.join(userRoom(socket.user.user_id));
    registerTyping(socket);
    calls.register(socket);
  });

  // Routes and scheduled jobs push through this.
  global.io = io;
  return io;
};

module.exports = { attachRealtime };
