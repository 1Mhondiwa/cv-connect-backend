const activities = require('../services/activities');
const applications = require('../services/applications');

const submit = async (req, res) => {
  const application = await applications.submit(req.body);
  res.status(201).json({ success: true, message: 'Application submitted successfully', data: application });
};

const list = async (req, res) => {
  res.json({ success: true, requests: await applications.listAll() });
};

const review = async (req, res) => {
  const { status, review_notes: notes, password } = req.body;
  const application = await applications.review(req.params.id, req.user.user_id, { status, notes, password });
  await activities.record(req.user, 'Application Reviewed', `${application.company_name}: ${status}`);
  res.json({
    success: true,
    message: status === 'approved' ? 'Application approved and account created' : 'Application rejected',
    data: application
  });
};

module.exports = { submit, list, review };
