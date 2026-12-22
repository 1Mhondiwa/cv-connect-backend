const activities = require('../services/activities');
const interviews = require('../services/interviews');
const notifications = require('../services/notifications');
const { readPage } = require('../utils/pages');

const schedule = async (req, res) => {
  const { interview_id, interview_type, scheduled_date } = await interviews.schedule(req.user, req.body);
  await activities.record(req.user, 'interview_scheduled', 'Invited a freelancer to an interview', 'scheduled');
  res.status(201).json({
    success: true,
    message: 'Interview scheduled successfully',
    data: { interview_id, interview_type, scheduled_date }
  });
};

const list = async (req, res) => {
  res.json({ success: true, interviews: await interviews.listForUser(req.user, req.query.status, readPage(req.query, 50)) });
};

const respond = async (req, res) => {
  const { interview_id, response } = req.body;
  await interviews.respond(req.user, interview_id, response);
  await activities.record(req.user, 'interview_invitation_response', `You ${response} an interview`, response);
  res.json({ success: true, message: `Interview invitation ${response}`, data: { interview_id, response } });
};

const changeStatus = async (req, res) => {
  const { interview_id, status } = req.body;
  await interviews.changeStatus(req.user, interview_id, status);
  await activities.record(req.user, 'interview_status_updated', null, status);
  res.json({ success: true, message: 'Interview status updated', data: { interview_id, status } });
};

const addFeedback = async (req, res) => {
  const feedbackId = await interviews.addFeedback(req.user, req.body.interview_id, req.body);
  await activities.record(req.user, 'interview_feedback_submitted');
  res.status(201).json({ success: true, message: 'Feedback submitted successfully', data: { feedback_id: feedbackId } });
};

const listMyFeedback = async (req, res) => {
  res.json({ success: true, data: await interviews.listFeedbackFor(req.user.freelancer_id) });
};

const listNotifications = async (req, res) => {
  res.json({ success: true, data: await notifications.listForUser(req.user.user_id, readPage(req.query, 50).limit) });
};

const markNotificationRead = async (req, res) => {
  await notifications.markRead(req.user.user_id, req.params.id);
  res.json({ success: true, message: 'Notification marked as read' });
};

module.exports = {
  schedule, list, respond, changeStatus, addFeedback, listMyFeedback, listNotifications, markNotificationRead
};
