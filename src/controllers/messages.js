const messages = require('../services/messages');
const { badRequest } = require('../utils/errors');
const { readPage } = require('../utils/pages');

const openConversation = async (req, res) => {
  // Web sends the freelancer, the phone app sends whoever the other person is
  const otherId = req.body.freelancer_id || req.body.recipient_id;
  if (!otherId) throw badRequest('Please choose who to write to');
  const { conversation, isNew } = await messages.open(req.user, otherId);
  res.status(isNew ? 201 : 200).json({ success: true, conversation });
};

const listConversations = async (req, res) => {
  res.json({ success: true, conversations: await messages.listConversations(req.user) });
};

const countUnread = async (req, res) => {
  const conversations = await messages.listConversations(req.user);
  res.json({ success: true, total_unread: conversations.reduce((sum, { unread_count: count }) => sum + count, 0) });
};

const listMessages = async (req, res) => {
  res.json({ success: true, ...(await messages.listMessages(req.user.user_id, req.params.id, readPage(req.query))) });
};

const markRead = async (req, res) => {
  res.json({ success: true, count: await messages.markRead(req.user.user_id, req.params.id) });
};

const send = async (req, res) => {
  const message = await messages.send(req.user.user_id, req.params.id, req.body.content);
  res.status(201).json({ success: true, message: 'Message sent successfully', data: message });
};

const remove = async (req, res) => {
  await messages.remove(req.user.user_id, req.params.id);
  res.json({ success: true, message: 'Message deleted successfully' });
};

module.exports = { openConversation, listConversations, countUnread, listMessages, markRead, send, remove };
