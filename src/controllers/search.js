const freelancers = require('../services/freelancers');
const associates = require('../services/associates');
const skills = require('../services/skills');
const { readPage } = require('../utils/pages');

const splitList = (text = '') => text.split(',').map((item) => item.trim()).filter(Boolean);

const findFreelancers = async (req, res) => {
  const { keyword, location, skills: names, min_experience: minExperience, max_experience: maxExperience } = req.query;
  const filters = { keyword, location, minExperience, maxExperience, skills: splitList(names) };
  res.json({ success: true, ...(await freelancers.search(filters, readPage(req.query))) });
};

const getFreelancer = async (req, res) => {
  res.json({ success: true, freelancer: await freelancers.getProfile(req.params.id) });
};

const findAssociates = async (req, res) => {
  const { keyword, industry } = req.query;
  res.json({ success: true, ...(await associates.search({ keyword, industry }, readPage(req.query))) });
};

const listSkills = async (req, res) => {
  res.json({ success: true, skills: await skills.listAll() });
};

module.exports = { findFreelancers, getFreelancer, findAssociates, listSkills };
