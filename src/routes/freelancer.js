const { Router } = require('express');
const account = require('./account');
const freelancer = require('../controllers/freelancer');
const { authenticate, requireRole } = require('../middleware/auth');
const { acceptCv, acceptSignedContract } = require('../middleware/upload');
const { oneOf, required, requireFile, validate, wholeNumber } = require('../middleware/validate');
const { LEVELS } = require('../services/skills');

const router = Router();
router.use(authenticate, requireRole('freelancer'));
router.use(account);

router.get('/profile', freelancer.getProfile);
router.put(
  '/profile',
  validate(required('first_name', 'First name'), required('last_name', 'Last name'), wholeNumber('years_experience', 'Years of experience')),
  freelancer.updateProfile
);
router.put('/availability', validate(oneOf('availability_status', ['available', 'busy', 'unavailable'])), freelancer.setAvailability);

router.post('/cv/upload', acceptCv, requireFile('Please choose a file'), freelancer.uploadCv);

const level = [oneOf('proficiency_level', LEVELS), wholeNumber('years_experience', 'Years')];
router.post('/skills', validate(required('skill_name', 'Skill name'), level), freelancer.addSkill);
router.put('/skills/:id', validate(level), freelancer.updateSkill);
router.delete('/skills/:id', freelancer.removeSkill);

const job = validate(required('title', 'Job title'), required('company', 'Company'));
router.post('/work-experience', job, freelancer.workExperience.add);
router.put('/work-experience/:id', job, freelancer.workExperience.update);
router.delete('/work-experience/:id', freelancer.workExperience.remove);

const qualification = validate(required('degree', 'Degree'), required('institution', 'Institution'));
router.post('/education', qualification, freelancer.education.add);
router.put('/education/:id', qualification, freelancer.education.update);
router.delete('/education/:id', freelancer.education.remove);

router.get('/hiring/history', freelancer.listContracts);
router.post(
  '/contract/:hireId/upload-signed',
  acceptSignedContract,
  requireFile('Please choose the signed contract'),
  freelancer.uploadSignedContract
);

module.exports = router;
