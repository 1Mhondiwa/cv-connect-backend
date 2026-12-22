// controllers/authController.js
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/database');
const { DEMO_ACCOUNTS } = require('../services/demoData');
const logger = require('../utils/logger');
const { validatePassword } = require('../utils/passwordValidator');
const { sendEmail } = require('../utils/mailer');
const { logActivity } = require('../utils/activityLogger');

const BCRYPT_ROUNDS = 12;
const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

const cleanEmail = (email) => String(email || '').trim().toLowerCase();

// Only a hash of a reset token is stored, so reading the database is not
// enough to take over an account.
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// An unset key refuses everyone. It never means "no key needed".
const matchesSecret = (given, expected) => {
  if (!expected || typeof given !== 'string') return false;
  return crypto.timingSafeEqual(Buffer.from(hashToken(given)), Buffer.from(hashToken(expected)));
};

// Generate JWT token
const generateToken = (userId) => {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return jwt.sign({ userId }, jwtSecret, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1h'
  });
};

// Register a new freelancer
const registerFreelancer = async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { password, first_name, last_name, phone } = req.body;
    const email = cleanEmail(req.body.email);
    
    // Check if email already exists
    const existingUser = await client.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists'
      });
    }
    
    // Hash password
    const hashedPassword = await hashPassword(password);
    
    // Begin transaction
    await client.query('BEGIN');
    
    // Create user record
    const userResult = await client.query(
      'INSERT INTO "User" (email, hashed_password, user_type, is_active, is_verified) VALUES ($1, $2, $3, $4, $5) RETURNING user_id',
      [email, hashedPassword, 'freelancer', true, true]
    );
    
    const userId = userResult.rows[0].user_id;
    
    // Create freelancer record
    const freelancerResult = await client.query(
      'INSERT INTO "Freelancer" (user_id, first_name, last_name, phone) VALUES ($1, $2, $3, $4) RETURNING freelancer_id',
      [userId, first_name, last_name, phone]
    );
    
    const freelancerId = freelancerResult.rows[0].freelancer_id;
    
    // Commit transaction
    await client.query('COMMIT');
    
    // Generate JWT token
    const token = generateToken(userId);
    
    return res.status(201).json({
      success: true,
      message: 'Freelancer registered successfully',
      data: {
        user_id: userId,
        freelancer_id: freelancerId,
        email,
        first_name,
        last_name,
        phone,
        token
      }
    });
  } catch (error) {
    // Rollback transaction on error
    await client.query('ROLLBACK');
    
    logger.error('Freelancer registration error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  } finally {
    // Release client back to pool
    client.release();
  }
};

// Admin adds a new associate
const addAssociate = async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { password, industry, contact_person, phone, address, website, company_name } = req.body;
    const email = cleanEmail(req.body.email);
    
    // Check if email already exists
    const existingUser = await client.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists'
      });
    }
    
    // Hash password
    const hashedPassword = await hashPassword(password);
    
    // Begin transaction
    await client.query('BEGIN');
    
    // Create user record with temporary password flag
    const userResult = await client.query(
      'INSERT INTO "User" (email, hashed_password, user_type, is_active, is_verified, has_changed_temp_password) VALUES ($1, $2, $3, $4, $5, $6) RETURNING user_id',
      [email, hashedPassword, 'associate', true, true, false]
    );
    
    const userId = userResult.rows[0].user_id;
    
    // Create associate record
    const associateResult = await client.query(
      'INSERT INTO "Associate" (user_id, industry, contact_person, phone, address, website, company_name, verified) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING associate_id',
      [userId, industry, contact_person, phone, address || null, website || null, company_name || null, true]
    );
    
    const associateId = associateResult.rows[0].associate_id;
    
    // Commit transaction
    await client.query('COMMIT');
    
    return res.status(201).json({
      
      success: true,
      message: 'Associate added successfully',
      data: {
        user_id: userId,
        associate_id: associateId,
        email,
        industry,
        contact_person,
        phone
      }
    });
  } catch (error) {
    // Rollback transaction on error
    await client.query('ROLLBACK');
    
    logger.error('Associate creation error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  } finally {
    // Release client back to pool
    client.release();
  }
};

// Answers a successful sign-in with a token and the details the apps show.
const startSession = async (res, user) => {
  // Update last login
  await db.query(
    'UPDATE "User" SET last_login = NOW() WHERE user_id = $1',
    [user.user_id]
  );
  
  // Generate token
  const token = generateToken(user.user_id);
  logger.auth('Token generated', { user_id: user.user_id });
  
  // Return different data based on user type
  let userData = {
    user_id: user.user_id,
    email: user.email,
    user_type: user.user_type,
    is_active: user.is_active,
    is_verified: user.is_verified,
    has_changed_temp_password: user.has_changed_temp_password
  };
  
  if (user.user_type === 'freelancer') {
    const freelancerResult = await db.query(
      'SELECT freelancer_id, first_name, last_name, phone, profile_picture_url FROM "Freelancer" WHERE user_id = $1',
      [user.user_id]
    );
    
    if (freelancerResult.rowCount > 0) {
      userData = {
        ...userData,
        ...freelancerResult.rows[0]
      };
    }
  } else if (user.user_type === 'associate') {
    const associateResult = await db.query(
      'SELECT associate_id, industry, contact_person, phone FROM "Associate" WHERE user_id = $1',
      [user.user_id]
    );
    
    if (associateResult.rowCount > 0) {
      userData = {
        ...userData,
        ...associateResult.rows[0]
      };
    }
  }
  
  return res.status(200).json({
    success: true,
    message: 'Login successful',
    token,
    user: userData
  });
};

// User login (admin, associate, freelancer)
const login = async (req, res) => {
  try {
    const { password } = req.body;
    const email = cleanEmail(req.body.email);
    
    logger.auth('Login attempt', { email });
    
    // Check if user exists
    const userResult = await db.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (userResult.rowCount === 0) {
      logger.auth('User not found', { email });
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }
    
    const user = userResult.rows[0];
    logger.auth('User found', { user_id: user.user_id, user_type: user.user_type });
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.hashed_password);
    
    if (!isPasswordValid) {
      logger.auth('Invalid password', { user_id: user.user_id });
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }
    
    // Check if user is active
    if (!user.is_active) {
      logger.auth('Inactive user login attempt', { user_id: user.user_id });
      return res.status(403).json({
        success: false,
        message: 'Account is inactive. Please contact admin.'
      });
    }
    
    return await startSession(res, user);
  } catch (error) {
    logger.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

// Lets a visitor try the app as an invented company or freelancer.
const demoLogin = async (req, res) => {
  try {
    const email = process.env.DEMO_DATA === 'true' && Object.hasOwn(DEMO_ACCOUNTS, req.body.role) && DEMO_ACCOUNTS[req.body.role];
    const result = email && await db.query('SELECT * FROM "User" WHERE email = $1 AND is_active', [email]);
    if (!result?.rowCount) {
      return res.status(404).json({ success: false, message: 'The demo is not available' });
    }
    return await startSession(res, result.rows[0]);
  } catch (error) {
    logger.error('Demo login error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Changes the password of whoever is signed in, whatever their role.
const changePassword = async (req, res) => {
  try {
    const { user_id: userId, user_type: role } = req.user;
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Both the current and the new password are required' });
    }
    const { isValid, errors } = validatePassword(newPassword);
    if (!isValid) return res.status(400).json({ success: false, message: errors[0] });

    const { rows: [user] } = await db.query('SELECT hashed_password FROM "User" WHERE user_id = $1', [userId]);
    if (!(await bcrypt.compare(oldPassword, user.hashed_password))) {
      return res.status(400).json({ success: false, message: 'The current password is not correct' });
    }

    await db.query(
      'UPDATE "User" SET hashed_password = $1, has_changed_temp_password = TRUE WHERE user_id = $2',
      [await hashPassword(newPassword), userId]
    );
    await logActivity({ user_id: userId, role, activity_type: 'Password Changed' });
    return res.json({ success: true, message: 'Password changed' });
  } catch (error) {
    logger.error('Change password error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Reset password request
const requestPasswordReset = async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);
    
    // Check if user exists
    const userResult = await db.query(
      'SELECT user_id FROM "User" WHERE email = $1',
      [email]
    );
    
    if (userResult.rowCount === 0) {
      // For security reasons, don't reveal that the email doesn't exist
      return res.status(200).json({
        success: true,
        message: 'If your email exists in our system, you will receive a password reset link'
      });
    }
    
    const userId = userResult.rows[0].user_id;
    
    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenExpires = new Date();
    tokenExpires.setHours(tokenExpires.getHours() + 1); // Token valid for 1 hour
    
    // Save token to database
    await db.query(
      'UPDATE "User" SET verification_token = $1, token_expires_at = $2 WHERE user_id = $3',
      [hashToken(resetToken), tokenExpires, userId]
    );
    
    // Not awaited: the answer must not take longer when the account exists.
    sendEmail({
      to: email,
      subject: 'Reset your CV Connect password',
      text: `Someone asked to reset the password for this CV Connect account.

Choose a new password here, within one hour:
${process.env.CLIENT_URL}/reset-password?token=${resetToken}

If this wasn't you, you can ignore this email.`
    });

    const response = {
      success: true,
      message: 'If your email exists in our system, you will receive a password reset link'
    };

    // Only expose the token in non-production environments
    if (['development', 'test'].includes(process.env.NODE_ENV)) {
      response.debug = {
        reset_token: resetToken,
        expires: tokenExpires
      };
    }

    return res.status(200).json(response);
  } catch (error) {
    logger.error('Password reset request error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

// Reset password with token
const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    
    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: 'Token and new password are required'
      });
    }
    
    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.errors[0] // Return first error
      });
    }
    
    // Find user with this token
    const userResult = await db.query(
      'SELECT user_id FROM "User" WHERE verification_token = $1 AND token_expires_at > NOW()',
      [hashToken(token)]
    );
    
    if (userResult.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }
    
    const userId = userResult.rows[0].user_id;
    
    // Hash new password
    const hashedPassword = await hashPassword(password);
    
    // Update password and clear token
    await db.query(
      'UPDATE "User" SET hashed_password = $1, verification_token = NULL, token_expires_at = NULL WHERE user_id = $2',
      [hashedPassword, userId]
    );
    
    return res.status(200).json({
      success: true,
      message: 'Password updated successfully'
    });
  } catch (error) {
    logger.error('Password reset error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

// Create admin user (only used once for initial setup)
const createAdmin = async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { password, secretKey } = req.body;
    const email = cleanEmail(req.body.email);
    
    // Check if secret key matches
    if (!matchesSecret(secretKey, process.env.ADMIN_SECRET_KEY)) {
      return res.status(403).json({
        success: false,
        message: 'Invalid secret key'
      });
    }
    
    const passwordCheck = validatePassword(password || '');
    if (!email || !passwordCheck.isValid) {
      return res.status(400).json({
        success: false,
        message: email ? passwordCheck.errors[0] : 'Email is required'
      });
    }
    
    // Check if email already exists
    const existingUser = await client.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists'
      });
    }
    
    // Hash password
    const hashedPassword = await hashPassword(password);
    
    // Create admin user
    const userResult = await client.query(
      'INSERT INTO "User" (email, hashed_password, user_type, is_active, is_verified) VALUES ($1, $2, $3, $4, $5) RETURNING user_id',
      [email, hashedPassword, 'admin', true, true]
    );
    
    const userId = userResult.rows[0].user_id;
    
    // Generate JWT token
    const token = generateToken(userId);
    
    return res.status(201).json({
      success: true,
      message: 'Admin user created successfully',
      data: {
        user_id: userId,
        email,
        token
      }
    });
  } catch (error) {
    logger.error('Admin creation error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  } finally {
    // Release client back to pool
    client.release();
  }
};

// Create ECS Employee user (ESC Admin only)
const createECSEmployee = async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { password, first_name, last_name, phone, department, position, employee_id_number, secretKey } = req.body;
    const email = cleanEmail(req.body.email);
    
    // Check if secret key matches ECS Employee secret key
    if (!matchesSecret(secretKey, process.env.ECS_EMPLOYEE_SECRET_KEY)) {
      return res.status(403).json({
        success: false,
        message: 'Invalid secret key'
      });
    }
    
    const passwordCheck = validatePassword(password || '');
    if (!email || !passwordCheck.isValid) {
      return res.status(400).json({
        success: false,
        message: email ? passwordCheck.errors[0] : 'Email is required'
      });
    }
    
    // Check if email already exists
    const existingUser = await client.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists'
      });
    }
    
    // Check if employee ID number already exists
    if (employee_id_number) {
      const existingEmployee = await client.query(
        'SELECT * FROM "ECS_Employee" WHERE employee_id_number = $1',
        [employee_id_number]
      );
      
      if (existingEmployee.rowCount > 0) {
        return res.status(409).json({
          success: false,
          message: 'Employee ID number already exists'
        });
      }
    }
    
    // Begin transaction
    await client.query('BEGIN');
    
    // Hash password
    const hashedPassword = await hashPassword(password);
    
    // Create user record
    const userResult = await client.query(
      'INSERT INTO "User" (email, hashed_password, user_type, is_active, is_verified) VALUES ($1, $2, $3, $4, $5) RETURNING user_id',
      [email, hashedPassword, 'ecs_employee', true, true]
    );
    
    const userId = userResult.rows[0].user_id;
    
    // Create ECS Employee record
    const employeeResult = await client.query(
      'INSERT INTO "ECS_Employee" (user_id, first_name, last_name, phone, department, position, employee_id_number) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING employee_id',
      [userId, first_name, last_name, phone || null, department || null, position || null, employee_id_number || null]
    );
    
    const employeeId = employeeResult.rows[0].employee_id;
    
    // Commit transaction
    await client.query('COMMIT');
    
    // Generate JWT token
    const token = generateToken(userId);
    
    return res.status(201).json({
      success: true,
      message: 'ECS Employee created successfully',
      data: {
        user_id: userId,
        employee_id: employeeId,
        email,
        first_name,
        last_name,
        phone,
        department,
        position,
        employee_id_number,
        token
      }
    });
  } catch (error) {
    // Rollback transaction on error
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      logger.error('Rollback error:', rollbackError);
    }
    logger.error('ECS Employee creation error:', {
      message: error.message,
      code: error.code,
      detail: error.detail,
      stack: error.stack
    });
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message,
      detail: error.detail
    });
  } finally {
    // Release client back to pool
    client.release();
  }
};

// Verify email token
const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    
    // Find user with this token
    const userResult = await db.query(
      'SELECT user_id FROM "User" WHERE verification_token = $1 AND token_expires_at > NOW()',
      [hashToken(token)]
    );
    
    if (userResult.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }
    
    const userId = userResult.rows[0].user_id;
    
    // Mark user as verified and clear token
    await db.query(
      'UPDATE "User" SET is_verified = true, verification_token = NULL, token_expires_at = NULL WHERE user_id = $1',
      [userId]
    );

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully'
    });
  } catch (error) {
    logger.error('Email verification error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

module.exports = {
  registerFreelancer,
  addAssociate,
  login,
  demoLogin,
  changePassword,
  requestPasswordReset,
  resetPassword,
  createAdmin,
  createECSEmployee,
  verifyEmail
};