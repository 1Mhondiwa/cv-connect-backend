const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const bcrypt = require('bcryptjs');
const logger = require('../utils/logger');
const { sendEmail } = require('../utils/mailer');
const { validatePassword } = require('../utils/passwordValidator');
const { publicFormLimiter } = require('../middleware/protection');

// Submit associate request
const submitAssociateRequest = async (req, res) => {
  try {
    const { email, company_name, industry, contact_person, phone, address, website, request_reason } = req.body;
    
    // Validate required fields
    if (!email || !company_name || !industry || !contact_person || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields'
      });
    }

    // Insert into Associate_Request table
    const result = await pool.query(
      `INSERT INTO "Associate_Request" (email, company_name, industry, contact_person, phone, address, website, request_reason, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING request_id, email, company_name`,
      [email, company_name, industry, contact_person, phone, address || null, website || null, request_reason || null, 'pending']
    );

    return res.status(201).json({
      success: true,
      message: 'Associate request submitted successfully',
      data: {
        request_id: result.rows[0].request_id,
        email: result.rows[0].email,
        company_name: result.rows[0].company_name
      }
    });
  } catch (error) {
    logger.error('Error submitting associate request:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

const getAllAssociateRequests = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM "Associate_Request" ORDER BY created_at DESC`
    );
    
    return res.json({
      success: true,
      requests: result.rows
    });
  } catch (error) {
    logger.error('Error fetching associate requests:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

const getAssociateRequestById = async (req, res) => {
  try {
    const { requestId } = req.params;
    
    const result = await pool.query(
      `SELECT * FROM "Associate_Request" WHERE request_id = $1`,
      [requestId]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }
    
    return res.json({
      success: true,
      request: result.rows[0]
    });
  } catch (error) {
    logger.error('Error fetching associate request:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Approving a request creates the company's account with a temporary password,
// which they must change when they first sign in.
const reviewAssociateRequest = async (req, res) => {
  const { requestId } = req.params;
  const { status, review_notes, password } = req.body;

  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid status' });
  }
  if (status === 'approved') {
    const passwordCheck = validatePassword(password || '');
    if (!passwordCheck.isValid) {
      return res.status(400).json({ success: false, message: passwordCheck.errors[0] });
    }
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const refuse = async (code, message) => {
      await client.query('ROLLBACK');
      return res.status(code).json({ success: false, message });
    };

    const found = await client.query('SELECT * FROM "Associate_Request" WHERE request_id = $1 FOR UPDATE', [requestId]);
    const request = found.rows[0];
    if (!request) return await refuse(404, 'Request not found');
    if (request.status !== 'pending') return await refuse(409, 'This request has already been reviewed');

    if (status === 'approved') {
      const email = request.email.trim().toLowerCase();
      const taken = await client.query('SELECT 1 FROM "User" WHERE LOWER(email) = $1', [email]);
      if (taken.rowCount > 0) return await refuse(409, 'An account with this email already exists');

      const user = await client.query(
        `INSERT INTO "User" (email, hashed_password, user_type, is_active, is_verified, has_changed_temp_password)
         VALUES ($1, $2, 'associate', TRUE, TRUE, FALSE) RETURNING user_id`,
        [email, await bcrypt.hash(password, 12)]
      );
      await client.query(
        `INSERT INTO "Associate" (user_id, company_name, industry, contact_person, phone, address, website, verified)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
        [user.rows[0].user_id, request.company_name, request.industry, request.contact_person, request.phone, request.address, request.website]
      );
    }

    const reviewed = await client.query(
      `UPDATE "Associate_Request"
       SET status = $1, reviewed_by = $2, review_notes = $3, reviewed_at = NOW()
       WHERE request_id = $4
       RETURNING *`,
      [status, req.user.user_id, review_notes || null, requestId]
    );
    await client.query('COMMIT');

    if (status === 'approved') {
      sendEmail({
        to: request.email,
        subject: 'Your CV Connect account is ready',
        text: `Hello ${request.contact_person},\n\nYour company account has been approved. The CV Connect team will share your temporary password with you, or you can choose your own here:\n${process.env.CLIENT_URL}/forgot-password\n\nThen sign in at ${process.env.CLIENT_URL}/login`
      });
    }

    return res.json({
      success: true,
      message: status === 'approved' ? 'Request approved and account created' : 'Request rejected',
      data: reviewed.rows[0]
    });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    logger.error('Error reviewing associate request:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  } finally {
    if (client) client.release();
  }
};

// Routes
// Public: companies apply through the website form
router.post('/submit', publicFormLimiter, submitAssociateRequest);
// Admin/ECS only: request data contains applicant PII
router.get('/requests', authenticateToken, requireRole(['admin', 'ecs_employee']), getAllAssociateRequests);
router.get('/requests/:requestId', authenticateToken, requireRole(['admin', 'ecs_employee']), getAssociateRequestById);
router.put('/requests/:requestId/review', authenticateToken, requireRole(['admin', 'ecs_employee']), reviewAssociateRequest);

module.exports = router;
