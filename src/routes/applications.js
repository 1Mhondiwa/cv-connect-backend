// Companies apply for an account here, and staff answer.
const { Router } = require('express');
const applications = require('../controllers/applications');
const { authenticate, requireStaff } = require('../middleware/auth');
const { publicFormLimiter } = require('../middleware/rateLimit');
const { email, newPassword, oneOf, required, validate } = require('../middleware/validate');

const router = Router();

router.post(
  '/submit',
  publicFormLimiter,
  validate(
    email(),
    required('company_name', 'Company name'),
    required('industry', 'Industry'),
    required('contact_person', 'Contact person'),
    required('phone', 'Phone number')
  ),
  applications.submit
);

router.use(authenticate, requireStaff);
router.get('/requests', applications.list);
router.put(
  '/requests/:id/review',
  validate(
    oneOf('status', ['approved', 'rejected']),
    // Only a new account needs a password
    newPassword('password', (req) => req.body.status === 'approved')
  ),
  applications.review
);

module.exports = router;
