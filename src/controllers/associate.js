const activities = require('../services/activities');
const associates = require('../services/associates');
const hires = require('../services/hires');
const talentRequests = require('../services/talentRequests');

const getProfile = async (req, res) => {
  res.json({ success: true, profile: await associates.getProfile(req.user.associate_id) });
};

const updateProfile = async (req, res) => {
  await associates.updateProfile(req.user.associate_id, req.body);
  await activities.record(req.user, 'Profile Updated');
  res.json({ success: true, message: 'Profile updated successfully' });
};

const createRequest = async (req, res) => {
  const requestId = await talentRequests.create(req.user.associate_id, req.body);
  await activities.record(req.user, 'Freelancer Request Submitted', `Asked for: ${req.body.title}`);
  res.status(201).json({ success: true, message: 'Freelancer request submitted successfully', request_id: requestId });
};

const listRequests = async (req, res) => {
  res.json({ success: true, requests: await talentRequests.listForAssociate(req.user.associate_id) });
};

const listRecommendations = async (req, res) => {
  const recommendations = await talentRequests.listRecommendations(req.user.associate_id, req.params.requestId);
  res.json({ success: true, recommendations });
};

const respond = async (req, res) => {
  const { freelancer_id: freelancerId, response, notes } = req.body;
  await talentRequests.respond(req.user.associate_id, req.params.requestId, { freelancerId, response, notes });
  await activities.record(req.user, 'Freelancer Recommendation Response');
  res.json({ success: true, message: 'Response submitted successfully' });
};

const listHired = async (req, res) => {
  res.json({ success: true, hired_freelancers: await hires.listForAssociate(req.user.associate_id) });
};

module.exports = { getProfile, updateProfile, createRequest, listRequests, listRecommendations, respond, listHired };
