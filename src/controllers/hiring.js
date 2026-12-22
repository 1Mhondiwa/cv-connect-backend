const activities = require('../services/activities');
const hires = require('../services/hires');

const hire = async (req, res) => {
  const created = await hires.hire(req.user.associate_id, req.body, req.file.filename);
  await activities.record(req.user, 'freelancer_hired', `Hired a freelancer for ${created.project_title}`);
  res.status(201).json({ success: true, message: 'Freelancer hired successfully', data: created });
};

const listRecent = async (req, res) => {
  res.json({ success: true, hires: await hires.listRecent() });
};

const getStats = async (req, res) => {
  res.json({ success: true, stats: await hires.count() });
};

module.exports = { hire, listRecent, getStats };
