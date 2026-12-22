const { Router } = require('express');
const account = require('./account');
const admin = require('../controllers/admin');
const { authenticate, requireStaff } = require('../middleware/auth');
const { requiredList, validate } = require('../middleware/validate');

const router = Router();
router.use(authenticate, requireStaff);
router.use(account);

router.get('/stats', admin.getStats);
router.get('/analytics', admin.getAnalytics);
router.get('/reports', admin.getReport);

router.get('/freelancers', admin.listFreelancers);
router.get('/freelancers/:id/profile', admin.getFreelancer);
router.put('/freelancers/:id/approve', admin.approveFreelancer);
router.put('/freelancers/:id/notes', validate(), admin.setNotes);

router.get('/associates', admin.listAssociates);
router.put('/users/:id/toggle-active', admin.toggleActive);

router.get('/associate-requests', admin.listRequests);
router.post(
  '/associate-requests/:id/recommendations',
  validate(requiredList('freelancer_ids', 'At least one freelancer')),
  admin.recommend
);

module.exports = router;
