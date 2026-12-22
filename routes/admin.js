// routes/admin.js
const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const db = require('../config/database');
const { removeFile, removeUpload } = require('../utils/fileStore');
const { uploadProfileImage } = require('../middleware/upload');
const { logActivity } = require('../utils/activityLogger'); // Added for new endpoints
const { withSignedCv } = require('../utils/fileLinks');
const logger = require('../utils/logger');

// Get system stats (ESC Admin)
router.get('/stats', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    // Get user count by type
    const userCountResult = await db.query(
      `SELECT user_type, COUNT(*) 
       FROM "User" 
       GROUP BY user_type`
    );
    
    // Get CV count
    const cvCountResult = await db.query('SELECT COUNT(*) FROM "CV"');
    
    // Get job posting count
    const jobCountResult = await db.query('SELECT COUNT(*) FROM "Job_Posting"');
    
    // Get message count
    const messageCountResult = await db.query('SELECT COUNT(*) FROM "Message"');
    
    // Get associate request counts by status
    const requestCountResult = await db.query(
      `SELECT status, COUNT(*) 
       FROM "Associate_Request" 
       GROUP BY status`
    );
    
    // Get freelancer availability counts
    const availabilityCountResult = await db.query(
      `SELECT availability_status, COUNT(*) 
       FROM "Freelancer" 
       GROUP BY availability_status`
    );
    
    // Format the user counts
    const userCounts = {};
    userCountResult.rows.forEach(row => {
      userCounts[row.user_type] = parseInt(row.count);
    });
    
    // Format the request counts
    const requestCounts = {};
    requestCountResult.rows.forEach(row => {
      requestCounts[row.status] = parseInt(row.count);
    });
    
    // Format the availability counts
    const availabilityCounts = {};
    availabilityCountResult.rows.forEach(row => {
      availabilityCounts[row.availability_status] = parseInt(row.count);
    });
    
    const stats = {
      users: userCounts,
      total_cvs: parseInt(cvCountResult.rows[0].count),
      total_jobs: parseInt(jobCountResult.rows[0].count),
      total_messages: parseInt(messageCountResult.rows[0].count),
      associate_requests: requestCounts,
      freelancer_availability: availabilityCounts
    };
    
    return res.status(200).json({
      success: true,
      stats
    });
  } catch (error) {
    logger.error('ESC Admin stats error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Get all freelancers with ECS Admin management fields (ESC Admin)
router.get('/freelancers', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { availability_status, approval_status, page = 1, limit = 100 } = req.query;
    const offset = (page - 1) * limit;

    logger.debug('🔍 Admin freelancers query - Query params:', { availability_status, approval_status, page, limit });

    let whereConditions = ['u.is_active = true'];
    const params = [];

    // Filter by availability status (real-time field)
    if (availability_status && availability_status !== 'all') {
      if (availability_status === 'available') {
        whereConditions.push(`f.availability_status = 'available'`);
      } else if (availability_status === 'unavailable') {
        whereConditions.push(`f.availability_status = 'unavailable'`);
      } else if (availability_status === 'busy') {
        whereConditions.push(`f.availability_status = 'busy'`);
      }
    }
    // If availability_status is 'all' or not provided, don't filter by availability

    // Filter by approval status
    if (approval_status && approval_status !== 'all') {
      if (approval_status === 'approved') {
        whereConditions.push(`f.is_approved = true`);
      } else if (approval_status === 'pending') {
        whereConditions.push(`f.is_approved = false`);
      }
    }
    // If approval_status is 'all' or not provided, don't filter by approval status

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    
    logger.debug('🔍 Admin freelancers query - Where conditions:', whereConditions);
    logger.debug('🔍 Admin freelancers query - Final WHERE clause:', whereClause);
    logger.debug('🔍 Admin freelancers query - Params:', params);

    // Count query
    const countQuery = `
      SELECT COUNT(*) 
      FROM "Freelancer" f
      JOIN "User" u ON f.user_id = u.user_id
      ${whereClause}
    `;
    logger.debug('🔍 Admin freelancers query - Count query:', countQuery);
    const countResult = await db.query(countQuery, params);
    const totalCount = parseInt(countResult.rows[0].count);
    logger.debug('🔍 Admin freelancers query - Count result:', totalCount);

    // Main query with all new ECS Admin management fields and completed jobs
    const mainQuery = `
      SELECT 
         f.freelancer_id,
         f.user_id,
         f.first_name,
         f.last_name,
         f.headline,
         f.phone,
         f.is_approved,
         f.approval_date,
         f.approved_by,
         f.is_available,
         f.availability_notes,
         f.admin_rating,
         f.admin_notes,
         f.last_admin_review,
         f.years_experience as experience_years,
         f.summary,
         f.profile_picture_url,
         f.current_status,
         f.linkedin_url,
         f.github_url,
         f.availability_status,
         f.address as location,
         u.email,
         u.created_at,
         u.last_login,
         u.is_active,
         u.is_verified,
         (
           SELECT COALESCE(
             json_agg(
               json_build_object(
                 'hire_id', h.hire_id,
                 'project_title', h.project_title,
                 'agreed_rate', h.agreed_rate,
                 'rate_type', h.rate_type,
                 'start_date', h.start_date,
                 'expected_end_date', h.expected_end_date,
                 'actual_end_date', h.actual_end_date,
                 'status', h.status,
                 'company_contact', a.contact_person,
                 'company_industry', a.industry
               ) ORDER BY h.actual_end_date DESC NULLS LAST
             ),
             '[]'::json
           )
           FROM "Freelancer_Hire" h
           JOIN "Associate" a ON h.associate_id = a.associate_id
           WHERE h.freelancer_id = f.freelancer_id AND h.status = 'completed'
         ) as completed_jobs,
         (
           SELECT COUNT(*) 
           FROM "Freelancer_Hire" h 
           WHERE h.freelancer_id = f.freelancer_id AND h.status = 'completed'
         ) as completed_jobs_count
       FROM "Freelancer" f
       JOIN "User" u ON f.user_id = u.user_id
       ${whereClause}
       ORDER BY 
         (SELECT COUNT(*) FROM "Freelancer_Hire" h WHERE h.freelancer_id = f.freelancer_id AND h.status = 'completed') DESC,
         f.availability_status ASC, 
         f.freelancer_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    
    logger.debug('🔍 Admin freelancers query - Main query:', mainQuery);
    logger.debug('🔍 Admin freelancers query - Query params:', [...params, limit, offset]);
    
    const freelancersResult = await db.query(mainQuery, [...params, limit, offset]);
    logger.debug('🔍 Admin freelancers query - Results count:', freelancersResult.rows.length);
    
    // Get skills for each freelancer separately to avoid JSON aggregation issues
    const freelancers = await Promise.all(
      freelancersResult.rows.map(async (freelancer) => {
        const skillsQuery = `
          SELECT s.skill_id, s.name as skill_name, fs.proficiency_level, fs.years_experience
          FROM "Freelancer_Skill" fs
          JOIN "Skill" s ON fs.skill_id = s.skill_id
          WHERE fs.freelancer_id = $1
          ORDER BY fs.proficiency_level DESC, s.name ASC
        `;
        
        const skillsResult = await db.query(skillsQuery, [freelancer.freelancer_id]);
        
        return {
          ...freelancer,
          skills: skillsResult.rows
        };
      })
    );
    
    const response = {
      success: true,
      freelancers: freelancers,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalCount,
        pages: Math.ceil(totalCount / limit)
      }
    };
    
    logger.debug('🔍 Admin freelancers query - Final response:', {
      success: response.success,
      freelancerCount: response.freelancers.length,
      totalCount: response.pagination.total
    });
    
    return res.status(200).json(response);
  } catch (error) {
    logger.error('Get freelancers error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Get all associates
router.get('/associates', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const associatesResult = await db.query(
      `SELECT a.*, u.email, u.created_at, u.last_login, u.is_active, u.is_verified
       FROM "Associate" a
       JOIN "User" u ON a.user_id = u.user_id
       ORDER BY a.associate_id DESC`
    );
    
    return res.status(200).json({
      success: true,
      associates: associatesResult.rows
    });
  } catch (error) {
    logger.error('Get associates error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Toggle user active status
router.put('/users/:userId/toggle-active', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Get current status
    const userResult = await db.query(
      'SELECT is_active FROM "User" WHERE user_id = $1',
      [userId]
    );
    
    if (userResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    const currentStatus = userResult.rows[0].is_active;
    
    // Toggle status
    await db.query(
      'UPDATE "User" SET is_active = $1 WHERE user_id = $2',
      [!currentStatus, userId]
    );

    return res.status(200).json({
      success: true,
      message: `User ${!currentStatus ? 'activated' : 'deactivated'} successfully`,
      is_active: !currentStatus
    });
  } catch (error) {
    logger.error('Toggle user error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Update freelancer availability status (ESC Admin)
router.put('/freelancers/:freelancerId/availability', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const { availability_status } = req.body;

    // Validate availability status
    if (!['available', 'unavailable', 'busy'].includes(availability_status)) {
      return res.status(400).json({
        success: false,
        message: 'Availability status must be: available, unavailable, or busy'
      });
    }

    // Check if freelancer exists
    const freelancerResult = await db.query(
      'SELECT freelancer_id FROM "Freelancer" WHERE freelancer_id = $1',
      [freelancerId]
    );

    if (freelancerResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Update availability status
    await db.query(
      'UPDATE "Freelancer" SET availability_status = $1 WHERE freelancer_id = $2',
      [availability_status, freelancerId]
    );

    return res.status(200).json({
      success: true,
      message: `Freelancer availability updated to ${availability_status}`,
      availability_status: availability_status
    });
  } catch (error) {
    logger.error('Update freelancer availability error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Upload or update admin profile image
router.post('/profile-image', authenticateToken, requireRole(['admin']), uploadProfileImage.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No image uploaded'
      });
    }
    const userId = req.user.user_id;
    // Get current admin info
    const userResult = await db.query(
      'SELECT profile_picture_url FROM "User" WHERE user_id = $1',
      [userId]
    );
    if (userResult.rowCount === 0) {
      await removeUpload(req.file);
      return res.status(404).json({
        success: false,
        message: 'Admin user not found'
      });
    }
    const oldImageUrl = userResult.rows[0].profile_picture_url;
    // Delete old image if it exists
    if (oldImageUrl) {
      await removeFile('profile_images', oldImageUrl);
    }
    // Update user with new image URL
    const imageUrl = `/uploads/profile_images/${req.file.filename}`;
    await db.query(
      'UPDATE "User" SET profile_picture_url = $1 WHERE user_id = $2',
      [imageUrl, userId]
    );
    return res.status(200).json({
      success: true,
      message: 'Profile image uploaded successfully',
      image_url: imageUrl
    });
  } catch (error) {
    logger.error('Admin profile image upload error:', error);
    await removeUpload(req.file);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Delete admin profile image
router.delete('/profile-image', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const userId = req.user.user_id;
    // Get current admin info
    const userResult = await db.query(
      'SELECT profile_picture_url FROM "User" WHERE user_id = $1',
      [userId]
    );
    if (userResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Admin user not found'
      });
    }
    const imageUrl = userResult.rows[0].profile_picture_url;
    // Delete image file if it exists
    if (imageUrl) {
      await removeFile('profile_images', imageUrl);
      // Update user record
      await db.query(
        'UPDATE "User" SET profile_picture_url = NULL WHERE user_id = $1',
        [userId]
      );
    }
    return res.status(200).json({
      success: true,
      message: 'Profile image deleted successfully'
    });
  } catch (error) {
    logger.error('Admin profile image deletion error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Freelancer approval endpoint
router.put('/freelancers/:freelancerId/approve', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const adminUserId = req.user.user_id;

    logger.debug(`🔐 ECS Admin ${adminUserId} approving freelancer ${freelancerId}`);

    // Update freelancer approval status
    const result = await db.query(
      `UPDATE "Freelancer" 
       SET is_approved = TRUE, 
           approval_date = CURRENT_TIMESTAMP, 
           approved_by = $1,
           last_admin_review = CURRENT_TIMESTAMP
       WHERE freelancer_id = $2`,
      [adminUserId, freelancerId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: adminUserId,
      role: 'admin',
      activity_type: 'Freelancer Approved',
      details: `Approved freelancer ID: ${freelancerId}`
    });

    logger.debug(`✅ Freelancer ${freelancerId} approved successfully by ECS Admin ${adminUserId}`);
    
    return res.status(200).json({
      success: true,
      message: 'Freelancer approved successfully'
    });
  } catch (error) {
    logger.error('❌ Freelancer approval error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Freelancer rejection endpoint
router.put('/freelancers/:freelancerId/reject', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const adminUserId = req.user.user_id;

    logger.debug(`🔐 ECS Admin ${adminUserId} rejecting freelancer ${freelancerId}`);

    // Update freelancer approval status
    const result = await db.query(
      `UPDATE "Freelancer" 
       SET is_approved = FALSE, 
           approval_date = NULL, 
           approved_by = NULL,
           last_admin_review = CURRENT_TIMESTAMP
       WHERE freelancer_id = $1`,
      [freelancerId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: adminUserId,
      role: 'admin',
      activity_type: 'Freelancer Rejected',
      details: `Rejected freelancer ID: ${freelancerId}`
    });

    logger.debug(`✅ Freelancer ${freelancerId} rejected successfully by ECS Admin ${adminUserId}`);
    
    return res.status(200).json({
      success: true,
      message: 'Freelancer rejected successfully'
    });
  } catch (error) {
    logger.error('❌ Freelancer rejection error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Update freelancer admin rating
router.put('/freelancers/:freelancerId/rating', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const { rating } = req.body;
    const adminUserId = req.user.user_id;

    logger.debug(`🔐 ECS Admin ${adminUserId} updating rating for freelancer ${freelancerId} to ${rating}`);

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: 'Rating must be between 1 and 5'
      });
    }

    // Update freelancer rating
    const result = await db.query(
      `UPDATE "Freelancer" 
       SET admin_rating = $1, 
           last_admin_review = CURRENT_TIMESTAMP
       WHERE freelancer_id = $2`,
      [rating, freelancerId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: adminUserId,
      role: 'admin',
      activity_type: 'Freelancer Rating Updated',
      details: `Updated rating to ${rating}/5 for freelancer ID: ${freelancerId}`
    });

    logger.debug(`✅ Freelancer ${freelancerId} rating updated to ${rating} by ECS Admin ${adminUserId}`);
    
    return res.status(200).json({
      success: true,
      message: 'Freelancer rating updated successfully'
    });
  } catch (error) {
    logger.error('❌ Freelancer rating update error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Update freelancer admin notes
router.put('/freelancers/:freelancerId/notes', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const { notes } = req.body;
    const adminUserId = req.user.user_id;

    logger.debug(`🔐 ECS Admin ${adminUserId} updating notes for freelancer ${freelancerId}`);

    // Update freelancer notes
    const result = await db.query(
      `UPDATE "Freelancer" 
       SET admin_notes = $1, 
           last_admin_review = CURRENT_TIMESTAMP
       WHERE freelancer_id = $2`,
      [notes, freelancerId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: adminUserId,
      role: 'admin',
      activity_type: 'Freelancer Notes Updated',
      details: `Updated admin notes for freelancer ID: ${freelancerId}`
    });

    logger.debug(`✅ Freelancer ${freelancerId} notes updated by ECS Admin ${adminUserId}`);
    
    return res.status(200).json({
      success: true,
      message: 'Freelancer notes updated successfully'
    });
  } catch (error) {
    logger.error('❌ Freelancer notes update error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Update freelancer availability
router.put('/freelancers/:freelancerId/availability', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    const { is_available } = req.body;
    const adminUserId = req.user.user_id;

    logger.debug(`🔐 ECS Admin ${adminUserId} updating availability for freelancer ${freelancerId} to ${is_available}`);

    // Update freelancer availability
    const result = await db.query(
      `UPDATE "Freelancer" 
       SET is_available = $1, 
           last_admin_review = CURRENT_TIMESTAMP
       WHERE freelancer_id = $2`,
      [is_available, freelancerId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: adminUserId,
      role: 'admin',
      activity_type: 'Freelancer Availability Updated',
      details: `Updated availability to ${is_available ? 'Available' : 'Unavailable'} for freelancer ID: ${freelancerId}`
    });

    logger.debug(`✅ Freelancer ${freelancerId} availability updated to ${is_available} by ECS Admin ${adminUserId}`);
    
    return res.status(200).json({
      success: true,
      message: 'Freelancer availability updated successfully'
    });
  } catch (error) {
    logger.error('❌ Freelancer availability update error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Get all associate freelancer requests (ESC Admin and ECS Employee)
router.get('/associate-requests', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    let whereConditions = [];
    const params = [];

    // Filter by status
    if (status && status !== 'all') {
      whereConditions.push(`r.status = $${params.length + 1}`);
      params.push(status);
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

    // Count query
    const countQuery = `
      SELECT COUNT(*) 
      FROM "Associate_Freelancer_Request" r
      JOIN "Associate" a ON r.associate_id = a.associate_id
      JOIN "User" u ON a.user_id = u.user_id
      ${whereClause}
    `;
    const countResult = await db.query(countQuery, params);
    const totalCount = parseInt(countResult.rows[0].count);

    // Main query
    const requestsResult = await db.query(
      `SELECT 
         r.*,
         a.contact_person,
         a.industry,
         u.email as associate_email,
         COALESCE(a.company_name, ar.company_name, 'Professional Services Ltd') AS company_name,
         COUNT(fr.recommendation_id) as recommendation_count
       FROM "Associate_Freelancer_Request" r
       JOIN "Associate" a ON r.associate_id = a.associate_id
       JOIN "User" u ON a.user_id = u.user_id
       LEFT JOIN "Associate_Request" ar ON u.email = ar.email
       LEFT JOIN "Freelancer_Recommendation" fr ON r.request_id = fr.request_id
       ${whereClause}
       GROUP BY r.request_id, a.contact_person, a.industry, u.email, a.company_name, ar.company_name
       ORDER BY r.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    logger.debug(`✅ Found ${requestsResult.rowCount} associate freelancer requests`);

    return res.status(200).json({
      success: true,
      requests: requestsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalCount,
        pages: Math.ceil(totalCount / limit)
      }
    });
  } catch (error) {
    logger.error('❌ Get associate requests error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Get detailed freelancer profile for ECS Employee recommendations
router.get('/freelancers/:freelancerId/profile', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { freelancerId } = req.params;
    
    logger.debug(`🔍 ECS Employee fetching detailed profile for freelancer ${freelancerId}`);
    
    // Get freelancer details with user info
    const freelancerResult = await db.query(
      `SELECT f.*, u.email, u.created_at, u.last_login, u.is_active, u.is_verified
       FROM "Freelancer" f
       JOIN "User" u ON f.user_id = u.user_id
       WHERE f.freelancer_id = $1`,
      [freelancerId]
    );
    
    if (freelancerResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Freelancer not found'
      });
    }
    
    const freelancer = freelancerResult.rows[0];
    
    // Get skills with proficiency levels
    const skillsResult = await db.query(
      `SELECT fs.*, s.name as skill_name
       FROM "Freelancer_Skill" fs
       JOIN "Skill" s ON fs.skill_id = s.skill_id
       WHERE fs.freelancer_id = $1
       ORDER BY fs.proficiency_level DESC, s.name ASC`,
      [freelancerId]
    );
    
    // Get CV information
    const cvResult = await db.query(
      'SELECT * FROM "CV" WHERE freelancer_id = $1',
      [freelancerId]
    );
    
    // Get completed contracts/jobs
    const completedJobsResult = await db.query(
      `SELECT 
         h.hire_id,
         h.created_at as hire_date,
         h.project_title,
         h.project_description,
         h.agreed_rate,
         h.rate_type,
         h.start_date,
         h.expected_end_date,
         h.actual_end_date,
         h.status,
         a.contact_person as company_contact,
         a.industry as company_industry,
         a.website as company_website,
         a.phone as company_phone,
         a.address as company_address
       FROM "Freelancer_Hire" h
       JOIN "Associate" a ON h.associate_id = a.associate_id
       WHERE h.freelancer_id = $1 AND h.status = 'completed'
       ORDER BY h.actual_end_date DESC NULLS LAST, h.created_at DESC`,
      [freelancerId]
    );
    
    // Combine all data
    const freelancerProfile = {
      ...freelancer,
      skills: skillsResult.rows,
      cv: withSignedCv(cvResult.rows[0]) || null,
      completed_jobs: completedJobsResult.rows
    };
    
    logger.debug(`✅ Detailed profile fetched for freelancer ${freelancerId}`);
    
    return res.status(200).json({
      success: true,
      freelancer: freelancerProfile
    });
  } catch (error) {
    logger.error('❌ Get freelancer profile error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Get specific associate request with details (ESC Admin and ECS Employee)
router.get('/associate-requests/:requestId', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const reviewerUserId = req.user.user_id;

    logger.debug(`🔍 ECS Admin/Employee ${reviewerUserId} fetching associate request ${requestId}`);

    // Get request details
    const requestResult = await db.query(
      `SELECT 
         r.*,
         a.contact_person,
         a.industry,
         a.phone,
         a.address,
         u.email as associate_email,
         ar.company_name
       FROM "Associate_Freelancer_Request" r
       JOIN "Associate" a ON r.associate_id = a.associate_id
       JOIN "User" u ON a.user_id = u.user_id
       LEFT JOIN "Associate_Request" ar ON u.email = ar.email
       WHERE r.request_id = $1`,
      [requestId]
    );

    if (requestResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    const request = requestResult.rows[0];

    // Get existing recommendations
    const recommendationsResult = await db.query(
      `SELECT 
         fr.*,
         f.first_name,
         f.last_name,
         f.headline,
         f.admin_rating,
         f.is_available,
         u.email as freelancer_email
       FROM "Freelancer_Recommendation" fr
       JOIN "Freelancer" f ON fr.freelancer_id = f.freelancer_id
       JOIN "User" u ON f.user_id = u.user_id
       WHERE fr.request_id = $1
       ORDER BY fr.is_highlighted DESC, fr.admin_rating DESC`,
      [requestId]
    );

    // Get associate responses
    const responsesResult = await db.query(
      `SELECT 
         fr.*,
         f.first_name,
         f.last_name,
         u.email as freelancer_email
       FROM "Request_Response" fr
       JOIN "Freelancer" f ON fr.freelancer_id = f.freelancer_id
       JOIN "User" u ON f.user_id = u.user_id
       WHERE fr.request_id = $1`,
      [requestId]
    );

    logger.debug(`✅ Request ${requestId} details fetched successfully`);

    return res.status(200).json({
      success: true,
      request,
      recommendations: recommendationsResult.rows,
      responses: responsesResult.rows
    });
  } catch (error) {
    logger.error('❌ Get request details error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Add freelancer recommendations to a request (ESC Admin and ECS Employee)
router.post('/associate-requests/:requestId/recommendations', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const { freelancer_ids, admin_notes, highlighted_freelancers } = req.body;
    const reviewerUserId = req.user.user_id;

    logger.debug(`🔍 ECS Admin/Employee ${reviewerUserId} adding recommendations to request ${requestId}`);

    if (!freelancer_ids || freelancer_ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one freelancer must be selected'
      });
    }

    // Verify the request exists
    const requestResult = await db.query(
      'SELECT status FROM "Associate_Freelancer_Request" WHERE request_id = $1',
      [requestId]
    );

    if (requestResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if request is already reviewed
    if (requestResult.rows[0].status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Request has already been reviewed'
      });
    }

    // Clear existing recommendations
    await db.query(
      'DELETE FROM "Freelancer_Recommendation" WHERE request_id = $1',
      [requestId]
    );

    // Add new recommendations
    for (let i = 0; i < freelancer_ids.length; i++) {
      const freelancerId = freelancer_ids[i];
      const isHighlighted = highlighted_freelancers && highlighted_freelancers.includes(freelancerId);
      
      await db.query(
        `INSERT INTO "Freelancer_Recommendation" 
         (request_id, freelancer_id, admin_notes, is_highlighted)
         VALUES ($1, $2, $3, $4)`,
        [requestId, freelancerId, admin_notes || '', isHighlighted]
      );
    }

    // Update request status
    await db.query(
      `UPDATE "Associate_Freelancer_Request" 
       SET status = 'provided', 
           reviewed_at = CURRENT_TIMESTAMP,
           reviewed_by = $1
       WHERE request_id = $2`,
      [reviewerUserId, requestId]
    );

    // Log the activity
    await logActivity({
      user_id: reviewerUserId,
      role: req.user.user_type,
      activity_type: 'Freelancer Recommendations Provided',
      details: `Request ID: ${requestId}, Freelancers: ${freelancer_ids.length}`
    });

    logger.debug(`✅ ${freelancer_ids.length} recommendations added to request ${requestId}`);

    return res.status(200).json({
      success: true,
      message: 'Recommendations added successfully'
    });
  } catch (error) {
    logger.error('❌ Add recommendations error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});

// Update request status (ESC Admin and ECS Employee)
router.put('/associate-requests/:requestId/status', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const { status, admin_notes } = req.body;
    const reviewerUserId = req.user.user_id;

    logger.debug(`🔍 ECS Admin/Employee ${reviewerUserId} updating request ${requestId} status to ${status}`);

    if (!['pending', 'reviewed', 'provided', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status'
      });
    }

    // Update request
    const result = await db.query(
      `UPDATE "Associate_Freelancer_Request" 
       SET status = $1, 
           admin_notes = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE request_id = $3`,
      [status, admin_notes, requestId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Log the activity
    await logActivity({
      user_id: reviewerUserId,
      role: req.user.user_type,
      activity_type: 'Request Status Updated',
      details: `Request ID: ${requestId}, New Status: ${status}`
    });

    logger.debug(`✅ Request ${requestId} status updated to ${status}`);

    return res.status(200).json({
      success: true,
      message: 'Request status updated successfully'
    });
  } catch (error) {
    logger.error('❌ Update request status error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message
    });
  }
});



// Analytics Endpoints for Real-time Data
// Get registration trends with real-time dates from system start
router.get('/analytics/registration-trends', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    // Get registration data for ALL users (not just those created after June 19)
    const result = await db.query(`
      SELECT 
        to_char(created_at, 'YYYY-MM-DD') as date,
        COUNT(*) as total_users,
        COUNT(CASE WHEN user_type = 'associate' THEN 1 END) as associates,
        COUNT(CASE WHEN user_type = 'freelancer' THEN 1 END) as freelancers,
        COUNT(CASE WHEN user_type = 'admin' THEN 1 END) as admins,
        COUNT(CASE WHEN user_type = 'ecs_employee' THEN 1 END) as ecs_employees
      FROM "User"
      GROUP BY to_char(created_at, 'YYYY-MM-DD')
      ORDER BY date ASC
    `);



    // Only include dates where we actually have data (no more filling with zeros)
    const dateRange = result.rows.map(row => ({
      date: row.date, // Now it's already a string in YYYY-MM-DD format
      total_users: parseInt(row.total_users),
      associates: parseInt(row.associates),
      freelancers: parseInt(row.freelancers),
      admins: parseInt(row.admins),
      ecs_employees: parseInt(row.ecs_employees)
    }));
    
    // Always include today's date (even if no registrations) - use local timezone
    const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD format in local timezone
    const hasToday = dateRange.some(item => item.date === today);
    
    if (!hasToday) {
      dateRange.push({
        date: today,
        total_users: 0,
        associates: 0,
        freelancers: 0,
        admins: 0,
        ecs_employees: 0
      });
    }



    return res.status(200).json({
      success: true,
      data: dateRange
    });
  } catch (error) {
    logger.error('Analytics registration trends error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch registration trends',
      error: error.message
    });
  }
});

// Get user type distribution
router.get('/analytics/user-type-distribution', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        user_type as type,
        COUNT(*) as count,
        CASE 
          WHEN user_type = 'freelancer' THEN '#fd680e'
          WHEN user_type = 'associate' THEN '#10b981'
          WHEN user_type = 'admin' THEN '#3b82f6'
          WHEN user_type = 'ecs_employee' THEN '#8b5cf6'
          ELSE '#6b7280'
        END as fill
      FROM "User"
      WHERE is_active = true
      GROUP BY user_type
      ORDER BY count DESC
    `);

    return res.status(200).json({
      success: true,
      data: result.rows.map(row => ({
        type: row.type === 'ecs_employee' ? 'ECS Employees' : row.type.charAt(0).toUpperCase() + row.type.slice(1) + 's',
        count: parseInt(row.count),
        fill: row.fill
      }))
    });
  } catch (error) {
    logger.error('Analytics user type distribution error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch user type distribution',
      error: error.message
    });
  }
});

// Get user activity status
router.get('/analytics/user-activity-status', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        CASE 
          WHEN is_active = true THEN 'Active'
          ELSE 'Inactive'
        END as status,
        COUNT(*) as count,
        CASE 
          WHEN is_active = true THEN '#10b981'
          ELSE '#6b7280'
        END as fill
      FROM "User"
      GROUP BY is_active
      ORDER BY count DESC
    `);

    return res.status(200).json({
      success: true,
      data: result.rows.map(row => ({
        status: row.status,
        count: parseInt(row.count),
        fill: row.fill
      }))
    });
  } catch (error) {
    logger.error('Analytics user activity status error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch user activity status',
      error: error.message
    });
  }
});

// Get CV upload trends from system start
router.get('/analytics/cv-upload-trends', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { days = 90, start_date, end_date } = req.query;
    
    let startDate, endDate;
    
    // Handle custom date range filtering
    if (start_date && end_date) {
      startDate = new Date(start_date);
      endDate = new Date(end_date);
      endDate.setHours(23, 59, 59, 999); // Set to end of day
    } else {
      // Default behavior: use days parameter or default to 90 days
      const daysBack = parseInt(days) || 90;
      endDate = new Date();
      endDate.setHours(23, 59, 59, 999); // Set to end of today
      startDate = new Date();
      startDate.setDate(startDate.getDate() - daysBack);
    }
    
    // Ensure start date is not before system start date
    const systemStartDate = new Date('2025-06-19');
    if (startDate < systemStartDate) {
      startDate = systemStartDate;
    }
    
    const result = await db.query(`
      SELECT 
        DATE(upload_date AT TIME ZONE 'Africa/Johannesburg') as date,
        COUNT(*) as uploads
      FROM "CV"
      WHERE upload_date >= $1 AND upload_date <= $2
      GROUP BY DATE(upload_date AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY date ASC
    `, [startDate, endDate]);

    // Create a map of actual CV upload data
    const uploadDataMap = new Map();
    result.rows.forEach(row => {
      const localDateStr = row.date.toLocaleDateString('en-CA'); // YYYY-MM-DD format in local timezone
      uploadDataMap.set(localDateStr, {
        date: localDateStr,
        uploads: parseInt(row.uploads)
      });
    });

    // Generate complete date range from June 19 to today with 0 values for missing dates
    const trends = [];
    const currentDate = new Date(startDate);
    
    while (currentDate <= endDate) {
      const dateStr = currentDate.toLocaleDateString('en-CA'); // YYYY-MM-DD format in local timezone
      const existingData = uploadDataMap.get(dateStr);
      
      if (existingData) {
        trends.push(existingData);
      } else {
        // No CV uploads on this date
        trends.push({
          date: dateStr,
          uploads: 0
        });
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }

    return res.status(200).json({
      success: true,
      data: trends
    });
  } catch (error) {
    logger.error('Analytics CV upload trends error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch CV upload trends',
      error: error.message
    });
  }
});

// Get top skills
router.get('/analytics/top-skills', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    // Get skills from normalized Skill and Freelancer_Skill tables for accurate counts
    const result = await db.query(`
      SELECT 
        s.name as skill,
        COUNT(fs.freelancer_id) as count
      FROM "Skill" s
      LEFT JOIN "Freelancer_Skill" fs ON s.skill_id = fs.skill_id
      WHERE s.name IS NOT NULL 
        AND s.name != ''
      GROUP BY s.skill_id, s.name
      HAVING COUNT(fs.freelancer_id) > 0
      ORDER BY count DESC
      LIMIT 10
    `);

    const skillsData = result.rows.map(row => ({
      skill: row.skill,
      count: parseInt(row.count),
      fill: getSkillColor(row.skill)
    }));

    logger.debug('📊 Top Skills Data:', skillsData);

    return res.status(200).json({
      success: true,
      data: skillsData
    });
  } catch (error) {
    logger.error('Analytics top skills error:', error);
    // Return empty array if there's an error
    return res.status(200).json({
      success: true,
      data: []
    });
  }
});

// The ten skills companies ask for most, across requests and job postings
router.get('/analytics/skills-demand', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT MIN(TRIM(skill)) AS skill, COUNT(*)::int AS count
      FROM (
        SELECT UNNEST(required_skills) AS skill FROM "Associate_Freelancer_Request" WHERE status <> 'cancelled'
        UNION ALL
        SELECT UNNEST(required_skills) FROM "Job_Posting" WHERE is_active
      ) requested
      WHERE TRIM(skill) <> ''
      GROUP BY LOWER(TRIM(skill))
      ORDER BY count DESC, skill
      LIMIT 10
    `);

    return res.status(200).json({
      success: true,
      data: result.rows.map((row) => ({ ...row, fill: getSkillColor(row.skill) }))
    });
  } catch (error) {
    logger.error('Skills demand error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// Helper function to get skill colors
function getSkillColor(skillName) {
  const skill = skillName?.toLowerCase();
  if (skill?.includes('javascript')) return '#fd680e';
  if (skill?.includes('react')) return '#10b981';
  if (skill?.includes('python')) return '#3b82f6';
  if (skill?.includes('node')) return '#8b5cf6';
  if (skill?.includes('sql') || skill?.includes('postgresql')) return '#f59e0b';
  if (skill?.includes('aws')) return '#ef4444';
  if (skill?.includes('java')) return '#dc2626';
  if (skill?.includes('html') || skill?.includes('css')) return '#7c3aed';
  if (skill?.includes('git')) return '#059669';
  if (skill?.includes('docker')) return '#2563eb';
  if (skill?.includes('mongodb')) return '#16a34a';
  if (skill?.includes('express')) return '#ea580c';
  if (skill?.includes('vue') || skill?.includes('angular')) return '#be185d';
  if (skill?.includes('typescript')) return '#0369a1';
  if (skill?.includes('php')) return '#9333ea';
  if (skill?.includes('c++') || skill?.includes('c#')) return '#0891b2';
  return '#6b7280';
}



// Get message trends from system start
router.get('/analytics/message-trends', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    // Always start from June 19, 2025 (your system start date)
    const startDate = new Date('2025-06-19');
    const endDate = new Date(); // Today
    
    const result = await db.query(`
      SELECT 
        DATE(sent_at) as date,
        COUNT(*) as messages,
        COUNT(DISTINCT conversation_id) as conversations
      FROM "Message"
      WHERE sent_at >= $1 AND sent_at <= $2
      GROUP BY DATE(sent_at)
      ORDER BY date ASC
    `, [startDate, endDate]);

    const trends = result.rows.map(row => ({
      date: row.date.toISOString().split('T')[0], // Format as YYYY-MM-DD string
      messages: parseInt(row.messages),
      conversations: parseInt(row.conversations)
    }));

    return res.status(200).json({
      success: true,
      data: trends
    });
  } catch (error) {
    logger.error('Analytics message trends error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch message trends',
      error: error.message
    });
  }
});

// Get user communication activity
router.get('/analytics/user-communication-activity', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        CASE 
          WHEN u.user_type = 'associate' THEN a.contact_person
          WHEN u.user_type = 'freelancer' THEN f.first_name || ' ' || f.last_name
          ELSE u.email
        END as user,
        COUNT(m.message_id) as messages,
        COUNT(DISTINCT m.conversation_id) as conversations,
        CASE 
          WHEN u.user_type = 'freelancer' THEN '#fd680e'
          WHEN u.user_type = 'associate' THEN '#10b981'
          WHEN u.user_type = 'admin' THEN '#3b82f6'
          ELSE '#6b7280'
        END as fill
      FROM "User" u
      LEFT JOIN "Associate" a ON u.user_id = a.user_id
      LEFT JOIN "Freelancer" f ON u.user_id = f.user_id
      LEFT JOIN "Message" m ON u.user_id = m.sender_id
      WHERE u.is_active = true
      GROUP BY u.user_id, u.user_type, a.contact_person, f.first_name, f.last_name
      ORDER BY messages DESC
      LIMIT 10
    `);

    return res.status(200).json({
      success: true,
      data: result.rows.map(row => ({
        user: row.user,
        messages: parseInt(row.messages),
        conversations: parseInt(row.conversations),
        fill: row.fill
      }))
    });
  } catch (error) {
    logger.error('Analytics user communication activity error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch user communication activity',
      error: error.message
    });
  }
});

// Get hired freelancers trends analytics
router.get('/analytics/hired-freelancers-trends', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    // Always start from June 19, 2025 (your system start date)
    const startDate = new Date('2025-06-19');
    const endDate = new Date(); // Today
    
    // Get hired freelancers data grouped by date
    const result = await db.query(`
      SELECT 
        DATE(h.hire_date) as date,
        COUNT(*) as hires,
        COUNT(CASE WHEN h.status = 'active' THEN 1 END) as active_hires,
        COUNT(CASE WHEN h.status = 'completed' THEN 1 END) as completed_hires
      FROM "Freelancer_Hire" h
      WHERE h.hire_date >= $1 AND h.hire_date <= $2
      GROUP BY DATE(h.hire_date)
      ORDER BY date ASC
    `, [startDate, endDate]);

    // Create a map of actual hire data
    const hireDataMap = new Map();
    result.rows.forEach(row => {
      const localDateStr = row.date.toLocaleDateString('en-CA'); // YYYY-MM-DD format in local timezone
      hireDataMap.set(localDateStr, {
        date: localDateStr, // Format as YYYY-MM-DD string
        hires: parseInt(row.hires),
        active_hires: parseInt(row.active_hires),
        completed_hires: parseInt(row.completed_hires)
      });
    });

    // Generate complete date range from June 19 to today
    const hiredTrends = [];
    const currentDate = new Date(startDate);
    
    while (currentDate <= endDate) {
      const dateString = currentDate.toLocaleDateString('en-CA'); // YYYY-MM-DD format in local timezone
      const existingData = hireDataMap.get(dateString);
      
      if (existingData) {
        hiredTrends.push(existingData);
      } else {
        // Add entry with 0 values for days with no activity
        hiredTrends.push({
          date: currentDate.toLocaleDateString('en-CA'), // Format as YYYY-MM-DD string in local timezone
          hires: 0,
          active_hires: 0,
          completed_hires: 0
        });
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }

    return res.status(200).json({
      success: true,
      data: hiredTrends
    });
  } catch (error) {
    logger.error('Analytics hired freelancers trends error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch hired freelancers trends',
      error: error.message
    });
  }
});

// Get visitor analytics data (real visitor tracking data)
router.get('/analytics/visitor-data', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { days = 90 } = req.query;
    
    logger.debug('📊 Visitor data API called with days parameter:', days);
    
    // Calculate date range based on days parameter
    const endDate = new Date(); // Today
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - parseInt(days));
    
    logger.debug('📅 Date range calculation:', {
      days: parseInt(days),
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString()
    });
    
    // Query real visitor tracking data
    const result = await db.query(`
      SELECT 
        visit_date as date,
        COUNT(CASE WHEN device_type = 'desktop' THEN 1 END) as desktop_visits,
        COUNT(CASE WHEN device_type = 'mobile' THEN 1 END) as mobile_visits,
        COUNT(*) as total_visits
      FROM "Visitor_Tracking"
      WHERE visit_date >= $1 AND visit_date <= $2
      GROUP BY visit_date
      ORDER BY visit_date ASC
    `, [startDate, endDate]);

    // Format the data for the chart
    const visitorData = result.rows.map(row => ({
      date: row.date,
      desktop: parseInt(row.desktop_visits) || 0,
      mobile: parseInt(row.mobile_visits) || 0,
      total: parseInt(row.total_visits) || 0
    }));

    // If we have only one data point, add yesterday with zero values to make lines visible
    let finalData = visitorData;
    if (visitorData.length === 1) {
      const yesterday = new Date(visitorData[0].date);
      yesterday.setDate(yesterday.getDate() - 1);
      
      finalData = [
        {
          date: yesterday,
          desktop: 0,
          mobile: 0,
          total: 0
        },
        ...visitorData
      ];
      logger.debug('📊 Added yesterday data point for line chart visibility');
    }

    logger.debug('📊 Real visitor tracking data:', {
      totalRows: result.rows.length,
      finalDataPoints: finalData.length,
      dateRange: finalData.length > 0 ? {
        firstDate: finalData[0].date,
        lastDate: finalData[finalData.length - 1].date
      } : null,
      totalVisits: finalData.reduce((sum, day) => sum + day.total, 0),
      sampleData: finalData.slice(0, 3)
    });

    return res.status(200).json({
      success: true,
      data: finalData
    });
  } catch (error) {
    logger.error('Analytics visitor data error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch visitor data',
      error: error.message
    });
  }
});

// ===================================================================
// INTERVIEW FEEDBACK ANALYTICS ENDPOINTS
// ===================================================================

// Get interview feedback analytics overview
router.get('/analytics/interview-feedback', authenticateToken, requireRole(['admin', 'ecs_employee']), async (req, res) => {
  try {
    const { timeRange = '30' } = req.query; // Default to last 30 days
    const days = parseInt(timeRange);
    
    logger.debug(`🔍 ECS Admin fetching interview feedback analytics for last ${days} days`);

    // Calculate date range
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // 1. Overall interview stats
    const overallStatsQuery = `
      SELECT 
        COUNT(DISTINCT i.interview_id) as total_interviews,
        COUNT(DISTINCT CASE WHEN i.status = 'completed' THEN i.interview_id END) as completed_interviews,
        COUNT(DISTINCT ifb.feedback_id) as total_feedback_submissions,
        ROUND(AVG(ifb.overall_rating), 2) as avg_overall_rating,
        COUNT(DISTINCT CASE WHEN ifb.recommendation = 'hire' THEN ifb.feedback_id END) as hire_recommendations,
        COUNT(DISTINCT CASE WHEN ifb.recommendation = 'no_hire' THEN ifb.feedback_id END) as no_hire_recommendations,
        COUNT(DISTINCT CASE WHEN ifb.recommendation = 'maybe' THEN ifb.feedback_id END) as maybe_recommendations
      FROM "Interview" i
      LEFT JOIN "Interview_Feedback" ifb ON i.interview_id = ifb.interview_id
      WHERE i.created_at >= $1
    `;

    const overallStats = await db.query(overallStatsQuery, [startDate]);

    // 2. Rating breakdown by category
    const ratingBreakdownQuery = `
      SELECT 
        ROUND(AVG(technical_skills_rating), 2) as avg_technical_skills,
        ROUND(AVG(communication_rating), 2) as avg_communication,
        ROUND(AVG(overall_rating), 2) as avg_overall,
        COUNT(*) as total_ratings
      FROM "Interview_Feedback" ifb
      JOIN "Interview" i ON ifb.interview_id = i.interview_id
      WHERE i.created_at >= $1 
        AND ifb.overall_rating IS NOT NULL
    `;

    const ratingBreakdown = await db.query(ratingBreakdownQuery, [startDate]);

    // 3. Recommendation distribution
    const recommendationDistQuery = `
      SELECT 
        recommendation,
        COUNT(*) as count,
        ROUND((COUNT(*) * 100.0 / SUM(COUNT(*)) OVER()), 1) as percentage
      FROM "Interview_Feedback" ifb
      JOIN "Interview" i ON ifb.interview_id = i.interview_id
      WHERE i.created_at >= $1 
        AND recommendation IS NOT NULL
      GROUP BY recommendation
      ORDER BY count DESC
    `;

    const recommendationDist = await db.query(recommendationDistQuery, [startDate]);

    // 4. Interview trends over time (weekly)
    const trendsQuery = `
      SELECT 
        DATE_TRUNC('week', i.created_at) as week,
        COUNT(DISTINCT i.interview_id) as interviews_count,
        COUNT(DISTINCT CASE WHEN i.status = 'completed' THEN i.interview_id END) as completed_count,
        ROUND(AVG(ifb.overall_rating), 2) as avg_rating,
        COUNT(DISTINCT CASE WHEN ifb.recommendation = 'hire' THEN ifb.feedback_id END) as hire_count
      FROM "Interview" i
      LEFT JOIN "Interview_Feedback" ifb ON i.interview_id = ifb.interview_id
      WHERE i.created_at >= $1
      GROUP BY DATE_TRUNC('week', i.created_at)
      ORDER BY week ASC
    `;

    const trends = await db.query(trendsQuery, [startDate]);

    // 5. Top performing industries (by average rating)
    const industryPerformanceQuery = `
      SELECT 
        a.industry,
        COUNT(DISTINCT i.interview_id) as interview_count,
        ROUND(AVG(ifb.overall_rating), 2) as avg_rating,
        COUNT(DISTINCT CASE WHEN ifb.recommendation = 'hire' THEN ifb.feedback_id END) as hire_count
      FROM "Interview" i
      JOIN "Associate" a ON i.associate_id = a.associate_id
      LEFT JOIN "Interview_Feedback" ifb ON i.interview_id = ifb.interview_id
      WHERE i.created_at >= $1 
        AND a.industry IS NOT NULL
        AND ifb.overall_rating IS NOT NULL
      GROUP BY a.industry
      HAVING COUNT(DISTINCT i.interview_id) >= 2  -- Only include industries with 2+ interviews
      ORDER BY avg_rating DESC, interview_count DESC
      LIMIT 10
    `;

    const industryPerformance = await db.query(industryPerformanceQuery, [startDate]);

    // 6. Evaluator type breakdown (Associate vs Freelancer feedback)
    const evaluatorBreakdownQuery = `
      SELECT 
        evaluator_type,
        COUNT(*) as feedback_count,
        ROUND(AVG(overall_rating), 2) as avg_rating,
        COUNT(CASE WHEN recommendation = 'hire' THEN 1 END) as hire_count
      FROM "Interview_Feedback" ifb
      JOIN "Interview" i ON ifb.interview_id = i.interview_id
      WHERE i.created_at >= $1
      GROUP BY evaluator_type
    `;

    const evaluatorBreakdown = await db.query(evaluatorBreakdownQuery, [startDate]);

    // 7. Success rate calculation
    const stats = overallStats.rows[0];
    const completionRate = stats.total_interviews > 0 ? 
      ((stats.completed_interviews / stats.total_interviews) * 100).toFixed(1) : 0;
    
    const hireRate = stats.total_feedback_submissions > 0 ? 
      ((stats.hire_recommendations / stats.total_feedback_submissions) * 100).toFixed(1) : 0;

    const response = {
      success: true,
      data: {
        timeRange: days,
        overview: {
          ...stats,
          completion_rate: parseFloat(completionRate),
          hire_rate: parseFloat(hireRate)
        },
        ratingBreakdown: ratingBreakdown.rows[0] || {},
        recommendationDistribution: recommendationDist.rows,
        trends: trends.rows,
        industryPerformance: industryPerformance.rows,
        evaluatorBreakdown: evaluatorBreakdown.rows
      }
    };

    logger.debug(`✅ Interview analytics fetched: ${stats.total_interviews} interviews, ${stats.total_feedback_submissions} feedback submissions`);

    return res.status(200).json(response);

  } catch (error) {
    logger.error('Interview feedback analytics error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch interview feedback analytics',
      error: error.message
    });
  }
});

module.exports = router;
