const accounts = require('../services/accounts');
const activities = require('../services/activities');
const analytics = require('../services/analytics');
const associates = require('../services/associates');
const freelancers = require('../services/freelancers');
const report = require('../services/report');
const talentRequests = require('../services/talentRequests');
const { readPage } = require('../utils/pages');

const getStats = async (req, res) => {
  res.json({ success: true, stats: await analytics.countAll() });
};

const getAnalytics = async (req, res) => {
  res.json({ success: true, data: await analytics.measure(req.query.days) });
};

const getReport = async (req, res) => {
  res.json({ success: true, data: await report.build() });
};

const listFreelancers = async (req, res) => {
  const { availability_status: availability, approval_status: approval } = req.query;
  const filters = {
    availability: availability === 'all' ? null : availability,
    isApproved: { approved: true, pending: false }[approval]
  };
  res.json({ success: true, ...(await freelancers.search(filters, readPage(req.query, 100), { forStaff: true })) });
};

const getFreelancer = async (req, res) => {
  res.json({ success: true, freelancer: await freelancers.getProfile(req.params.id, { forStaff: true }) });
};

const approveFreelancer = async (req, res) => {
  await freelancers.approve(req.params.id, req.user.user_id);
  await activities.record(req.user, 'Freelancer Approved', `Approved freelancer ${req.params.id}`);
  res.json({ success: true, message: 'Freelancer approved successfully' });
};

const setNotes = async (req, res) => {
  await freelancers.setNotes(req.params.id, req.body.notes);
  res.json({ success: true, message: 'Freelancer notes updated successfully' });
};

const listAssociates = async (req, res) => {
  res.json({ success: true, associates: await associates.listAll() });
};

const toggleActive = async (req, res) => {
  const isActive = await accounts.toggleActive(req.params.id);
  await activities.record(req.user, isActive ? 'User Activated' : 'User Deactivated', `User ${req.params.id}`);
  res.json({ success: true, message: `User ${isActive ? 'activated' : 'deactivated'} successfully`, is_active: isActive });
};

const listRequests = async (req, res) => {
  const status = !req.query.status || req.query.status === 'all' ? null : req.query.status;
  res.json({ success: true, ...(await talentRequests.listAll(status, readPage(req.query))) });
};

const recommend = async (req, res) => {
  const { freelancer_ids: freelancerIds, highlighted_freelancers: highlightedIds, admin_notes: notes } = req.body;
  await talentRequests.recommend(req.params.id, req.user.user_id, { freelancerIds, highlightedIds, notes });
  await activities.record(req.user, 'Freelancer Recommendations Provided', `Request ${req.params.id}, ${freelancerIds.length} freelancers`);
  res.json({ success: true, message: 'Recommendations saved' });
};

module.exports = {
  getStats, getAnalytics, getReport, listFreelancers, getFreelancer, approveFreelancer, setNotes,
  listAssociates, toggleActive, listRequests, recommend
};
