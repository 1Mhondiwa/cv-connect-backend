const activities = require('../services/activities');
const cvs = require('../services/cvs');
const freelancers = require('../services/freelancers');
const hires = require('../services/hires');
const skills = require('../services/skills');

const getProfile = async (req, res) => {
  res.json({ success: true, profile: await freelancers.getProfile(req.user.freelancer_id) });
};

const updateProfile = async (req, res) => {
  await freelancers.updateProfile(req.user.freelancer_id, req.body);
  await activities.record(req.user, 'Profile Updated');
  res.json({ success: true, message: 'Profile updated successfully' });
};

const setAvailability = async (req, res) => {
  const { availability_status: status } = req.body;
  await freelancers.setAvailability(req.user.freelancer_id, status);
  await activities.record(req.user, 'Availability Updated', `Changed availability to ${status}`);
  res.json({ success: true, message: `Availability status updated to ${status}`, availability_status: status });
};

const uploadCv = async (req, res) => {
  const cv = await cvs.saveUpload(req.user.freelancer_id, req.file);
  await activities.record(req.user, 'CV Uploaded', `Uploaded ${req.file.originalname}`);
  res.json({ success: true, message: 'CV uploaded successfully', ...cv });
};

const readSkill = ({ skill_name: name, proficiency_level: level, years_experience: years }) => ({ name, level, years });

const addSkill = async (req, res) => {
  const id = await skills.add(req.user.freelancer_id, readSkill(req.body));
  await activities.record(req.user, 'Skills Updated');
  res.status(201).json({ success: true, message: 'Skill added successfully', freelancer_skill_id: id });
};

const updateSkill = async (req, res) => {
  await skills.update(req.user.freelancer_id, req.params.id, readSkill(req.body));
  await activities.record(req.user, 'Skills Updated');
  res.json({ success: true, message: 'Skill updated successfully' });
};

const removeSkill = async (req, res) => {
  await skills.remove(req.user.freelancer_id, req.params.id);
  await activities.record(req.user, 'Skills Updated');
  res.json({ success: true, message: 'Skill deleted successfully' });
};

// Handlers for one list in the CV. Jobs and education work the same way.
const entriesOf = ({ list, label, fields }) => {
  const read = (body) => Object.fromEntries(fields.map((field) => [field, String(body[field] ?? '').trim()]));
  return {
    add: async (req, res) => {
      const entry = await cvs.addEntry(req.user.freelancer_id, list, read(req.body));
      await activities.record(req.user, `${label} Added`);
      res.status(201).json({ success: true, message: `${label} added successfully`, [list]: entry });
    },
    update: async (req, res) => {
      const entry = await cvs.updateEntry(req.user.freelancer_id, list, req.params.id, read(req.body));
      await activities.record(req.user, `${label} Updated`);
      res.json({ success: true, message: `${label} updated successfully`, [list]: entry });
    },
    remove: async (req, res) => {
      await cvs.removeEntry(req.user.freelancer_id, list, req.params.id);
      await activities.record(req.user, `${label} Deleted`);
      res.json({ success: true, message: `${label} deleted successfully` });
    }
  };
};

const workExperience = entriesOf({
  list: 'work_experience',
  label: 'Work Experience',
  fields: ['title', 'company', 'start_date', 'end_date', 'description']
});

const education = entriesOf({
  list: 'education',
  label: 'Education',
  fields: ['degree', 'field', 'institution', 'year']
});

const listContracts = async (req, res) => {
  res.json({ success: true, hiring_history: await hires.listForFreelancer(req.user.freelancer_id) });
};

const uploadSignedContract = async (req, res) => {
  const path = await hires.saveSignedContract(req.user.freelancer_id, req.params.hireId, req.file.filename);
  await activities.record(req.user, 'Signed Contract Uploaded');
  res.json({ success: true, message: 'Signed contract uploaded successfully', data: { signed_contract_path: path } });
};

module.exports = {
  getProfile, updateProfile, setAvailability, uploadCv, addSkill, updateSkill, removeSkill,
  workExperience, education, listContracts, uploadSignedContract
};
