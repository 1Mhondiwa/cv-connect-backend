const { Router } = require('express');
const hiring = require('../controllers/hiring');
const { authenticate, requireRole, requireStaff } = require('../middleware/auth');
const { acceptContract } = require('../middleware/upload');
const { required, requireFile, validate } = require('../middleware/validate');

const router = Router();
router.use(authenticate);

router.post(
  '/hire',
  requireRole('associate'),
  acceptContract,
  requireFile('Please attach the contract as a PDF'),
  validate(required('request_id', 'Request'), required('freelancer_id', 'Freelancer'), required('project_title', 'Project title')),
  hiring.hire
);
router.get('/recent-hires', requireStaff, hiring.listRecent);
router.get('/stats', requireStaff, hiring.getStats);

module.exports = router;
