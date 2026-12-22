const db = require('../config/database');
const { forbidden, notFound } = require('../utils/errors');
const { emitToUsers } = require('./liveEvents');
const { describePage } = require('../utils/pages');

// The conversation with the user ids of both people, or a refusal that does
// not say whether it exists.
const findOwn = async (userId, conversationId) => {
  const { rows: [conversation] } = await db.query(
    `SELECT c.conversation_id, a.user_id AS associate_user_id, f.user_id AS freelancer_user_id
     FROM conversations c
     JOIN associates a ON a.associate_id = c.associate_id
     JOIN freelancers f ON f.freelancer_id = c.freelancer_id
     WHERE c.conversation_id = $1`,
    [conversationId]
  );
  if (![conversation?.associate_user_id, conversation?.freelancer_user_id].includes(userId)) {
    throw notFound('Conversation not found');
  }
  return conversation;
};

const peopleIn = (conversation) => [conversation.associate_user_id, conversation.freelancer_user_id];

// Two people share one conversation, however often they start it.
// `otherId` is the freelancer for a company, and the company for a freelancer.
const open = async (user, otherId) => {
  const associateId = user.associate_id || otherId;
  const freelancerId = user.freelancer_id || otherId;
  const { rows: [created] } = await db.query(
    `INSERT INTO conversations (associate_id, freelancer_id) VALUES ($1, $2)
     ON CONFLICT (associate_id, freelancer_id) DO NOTHING RETURNING conversation_id`,
    [associateId, freelancerId]
  );
  if (created) return { conversation: created, isNew: true };
  const { rows: [conversation] } = await db.query(
    'SELECT conversation_id FROM conversations WHERE associate_id = $1 AND freelancer_id = $2',
    [associateId, freelancerId]
  );
  return { conversation, isNew: false };
};

// Each conversation with the other person's name and the latest message
const listConversations = async (user) => {
  const { rows } = await db.query(
    `SELECT c.conversation_id, c.associate_id, c.freelancer_id, c.created_at,
            CASE WHEN f.user_id = $1 THEN a.contact_person END AS associate_name,
            CASE WHEN f.user_id = $1 THEN a.company_name END AS associate_company,
            CASE WHEN a.user_id = $1 THEN f.first_name || ' ' || f.last_name END AS freelancer_name,
            last.content AS last_message, last.sent_at AS last_message_time,
            (SELECT COUNT(*)::int FROM messages m
             WHERE m.conversation_id = c.conversation_id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread_count
     FROM conversations c
     JOIN associates a ON a.associate_id = c.associate_id
     JOIN freelancers f ON f.freelancer_id = c.freelancer_id
     LEFT JOIN LATERAL (
       SELECT content, sent_at FROM messages m WHERE m.conversation_id = c.conversation_id
       ORDER BY sent_at DESC, message_id DESC LIMIT 1
     ) last ON TRUE
     WHERE $1 IN (a.user_id, f.user_id)
     ORDER BY COALESCE(last.sent_at, c.created_at) DESC`,
    [user.user_id]
  );
  return rows;
};

const markRead = async (userId, conversationId) => {
  await findOwn(userId, conversationId);
  const { rowCount } = await db.query(
    'UPDATE messages SET read_at = NOW() WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL',
    [conversationId, userId]
  );
  return rowCount;
};

// Page 1 holds the newest messages. Within a page, the oldest comes first.
const listMessages = async (userId, conversationId, page) => {
  await markRead(userId, conversationId);
  const [{ rows }, { rows: [{ total }] }] = await Promise.all([
    db.query(
      `SELECT message_id, conversation_id, sender_id, content, sent_at, read_at FROM messages
       WHERE conversation_id = $1 ORDER BY sent_at DESC, message_id DESC LIMIT $2 OFFSET $3`,
      [conversationId, page.limit, page.offset]
    ),
    db.query('SELECT COUNT(*)::int AS total FROM messages WHERE conversation_id = $1', [conversationId])
  ]);
  return { messages: rows.reverse(), pagination: describePage(page, total) };
};

const send = async (userId, conversationId, content) => {
  const conversation = await findOwn(userId, conversationId);
  const { rows: [message] } = await db.query(
    `INSERT INTO messages (conversation_id, sender_id, content) VALUES ($1, $2, $3)
     RETURNING message_id, conversation_id, sender_id, content, sent_at, read_at`,
    [conversationId, userId, content]
  );
  await emitToUsers(peopleIn(conversation), 'receive_message', message);
  return message;
};

const remove = async (userId, messageId) => {
  const { rows: [message] } = await db.query('SELECT conversation_id, sender_id FROM messages WHERE message_id = $1', [messageId]);
  if (!message) throw notFound('Message not found');
  const conversation = await findOwn(userId, message.conversation_id);
  if (message.sender_id !== userId) throw forbidden('You can only delete your own messages');
  await db.query('DELETE FROM messages WHERE message_id = $1', [messageId]);
  await emitToUsers(peopleIn(conversation), 'message_deleted', {
    message_id: Number(messageId),
    conversation_id: message.conversation_id
  });
};

module.exports = { findOwn, peopleIn, open, listConversations, listMessages, markRead, send, remove };
