const { Router } = require('express');
const search = require('../controllers/search');
const { authenticate, requireRole } = require('../middleware/auth');

const router = Router();
router.use(authenticate);

const forHiring = requireRole('associate', 'admin', 'ecs_employee');

router.get('/skills', forHiring, search.listSkills);
router.get('/freelancers', forHiring, search.findFreelancers);
router.get('/freelancers/:id', forHiring, search.getFreelancer);
// Freelancers look for a company to write to
router.get('/associates', requireRole('freelancer', 'admin', 'ecs_employee'), search.findAssociates);

module.exports = router;
