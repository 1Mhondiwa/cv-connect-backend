const express = require('express');
const { signInLimiter, publicFormLimiter } = require('../middleware/protection');
const router = express.Router();
const authController = require('../controllers/authController');
const { 
  validateUserRegistration, 
  validateAssociateCreation, 
  validateLogin 
} = require('../middleware/validation');
const { authenticateToken, requireRole } = require('../middleware/auth');

// Freelancer registration
router.post('/register', publicFormLimiter, validateUserRegistration, authController.registerFreelancer);

// User login (all roles)
router.post('/login', signInLimiter, validateLogin, authController.login);
router.post('/demo', signInLimiter, authController.demoLogin);
router.post('/change-password', authenticateToken, authController.changePassword);

// Admin adds a new associate
router.post(
  '/add-associate', 
  authenticateToken, 
  requireRole(['admin']), 
  validateAssociateCreation, 
  authController.addAssociate
);

// Add admin creation route
router.post('/create-admin', signInLimiter, authController.createAdmin);

// Add ECS Employee creation route
router.post('/create-ecs-employee', signInLimiter, authController.createECSEmployee);

// Add password reset routes
router.post('/request-reset', publicFormLimiter, authController.requestPasswordReset);
router.post('/reset-password', signInLimiter, authController.resetPassword);

// Add email verification route
router.get('/verify-email/:token', authController.verifyEmail);

// Add token verification route
router.get('/verify', authenticateToken, (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Token is valid',
    user: req.user
  });
});

module.exports = router;