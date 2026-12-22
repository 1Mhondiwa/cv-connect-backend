// The live connection for messages, notifications and calls. Every socket signs
// in with the same token as the API, and the server decides which user it
// belongs to. Nothing a client sends can claim to be someone else.
const { Server } = require('socket.io');
const logger = require('../utils/logger');
const { allowedOrigins } = require('../config/origins');
const accounts = require('../services/accounts');
const { emitToUsers, listen, userRoom } = require('../services/liveEvents');
const messages = require('../services/messages');
const { userIdFrom } = require('../utils/tokens');
const { registerCalls } = require('./calls');

const authenticateSocket = async (socket, next) => {
  try {
    const user = await accounts.findUser(userIdFrom(socket.handshake.auth?.token));
    if (!user?.is_active) return next(new Error('Authentication required'));
    socket.user = { user_id: user.user_id, user_type: user.user_type };
    return next();
  } catch (error) {
    logger.error('Socket authentication error:', error);
    return next(new Error('Server error'));
  }
};

// The other person in a conversation, or undefined if this user is not in it
const findRecipient = async (conversationId, userId) => {
  try {
    return messages.peopleIn(await messages.findOwn(userId, conversationId)).find((id) => id !== userId);
  } catch (error) {
    if (error.status === 404) return undefined;
    throw error;
  }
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
      await emitToUsers([recipient], 'user_typing', {
        conversation_id: conversationId,
        user_id: userId,
        typing: Boolean(data.typing)
      });
    } catch (error) {
      logger.error('Typing indicator error:', error);
    }
  });
};

// Keeps one connection for live events while anyone is here. If it breaks,
// events could be missed, so everyone reconnects and catches up.
const createListener = (io) => {
  const deliver = ({ rooms, event, data }) => io.to(rooms).emit(event, data);
  const reconnectEveryone = () => {
    listening = null;
    io.sockets.sockets.forEach((socket) => socket.conn.close());
  };
  let people = 0;
  let listening = null;

  const leave = async () => {
    people -= 1;
    if (people > 0) return;
    const stop = await listening?.catch(() => null);
    if (people > 0) return;
    listening = null;
    await stop?.();
  };
  const enter = async () => {
    people += 1;
    try {
      listening ??= listen(deliver, reconnectEveryone);
      await listening;
    } catch (error) {
      listening = null;
      throw error;
    }
  };
  return { enter, leave };
};

const attachRealtime = (server, options) => {
  const io = new Server(server, {
    cors: { origin: allowedOrigins },
    maxHttpBufferSize: 1e5
  });
  const listener = createListener(io);

  io.use(authenticateSocket);
  io.use((socket, next) => {
    listener.enter().then(() => next(), (error) => {
      logger.error('Could not listen for live events:', error);
      next(new Error('Server error'));
    });
    // Also covers someone who gives up before the connection is ready
    socket.conn.once('close', () => listener.leave());
  });
  io.on('connection', (socket) => {
    socket.join(userRoom(socket.user.user_id));
    registerTyping(socket);
    registerCalls(socket, options);
  });
  return io;
};

module.exports = { attachRealtime };
