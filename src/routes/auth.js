const { Router } = require('express');
const auth = require('../controllers/auth');
const { authenticate } = require('../middleware/auth');
const { publicFormLimiter, signInLimiter } = require('../middleware/rateLimit');
const { email, newPassword, required, validate } = require('../middleware/validate');

const router = Router();

const names = [required('first_name', 'First name'), required('last_name', 'Last name')];

router.post('/register', publicFormLimiter, validate(email(), newPassword('password'), names, required('phone', 'Phone number')), auth.register);
router.post('/login', signInLimiter, validate(email(), required('password', 'Password')), auth.login);
router.post('/demo', signInLimiter, auth.loginToDemo);
router.get('/verify', authenticate, auth.verify);

router.post('/change-password', authenticate, validate(required('oldPassword', 'Current password'), newPassword('newPassword')), auth.changePassword);
router.post('/request-reset', publicFormLimiter, validate(email()), auth.requestReset);
router.post('/reset-password', signInLimiter, validate(required('token', 'Token'), newPassword('password')), auth.resetPassword);

// Used once, to set the system up. Both need a secret key from the server's settings.
router.post('/create-admin', signInLimiter, validate(email(), newPassword('password')), auth.createAdmin);
router.post('/create-ecs-employee', signInLimiter, validate(email(), newPassword('password'), names), auth.createEmployee);

module.exports = router;
