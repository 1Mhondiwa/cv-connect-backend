const { Router } = require('express');
const account = require('./account');
const associate = require('../controllers/associate');
const { authenticate, requireRole } = require('../middleware/auth');
const { oneOf, required, requiredList, validate, wholeNumber } = require('../middleware/validate');

const router = Router();
router.use(authenticate, requireRole('associate'));
router.use(account);

router.get('/profile', associate.getProfile);
router.put('/profile', validate(required('industry', 'Industry'), required('contact_person', 'Contact person')), associate.updateProfile);

router.post(
  '/freelancer-request',
  validate(
    required('title', 'Title'),
    required('description', 'Description'),
    requiredList('required_skills', 'At least one skill'),
    wholeNumber('min_experience', 'Experience')
  ),
  associate.createRequest
);
router.get('/freelancer-requests', associate.listRequests);
router.get('/freelancer-requests/:requestId/recommendations', associate.listRecommendations);
router.post(
  '/freelancer-requests/:requestId/respond',
  validate(required('freelancer_id', 'Freelancer'), oneOf('response', ['interested', 'not_interested'])),
  associate.respond
);

router.get('/hired-freelancers', associate.listHired);

module.exports = router;
