// routes/interview.js
const express = require('express');
const db = require('../config/database');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const logger = require('../utils/logger');
const NotificationService = require('../services/notificationService');
const {
  scheduleInterview,
  getInterviews,
  respondToInvitation,
  submitFeedback,
  updateInterviewStatus
} = require('../controllers/interviewController');

// Schedule a new interview (Associate only)
router.post('/schedule', authenticateToken, requireRole(['associate']), scheduleInterview);

// Get interviews for current user (Associate or Freelancer)
router.get('/', authenticateToken, requireRole(['associate', 'freelancer']), getInterviews);

// Respond to interview invitation (Freelancer only)
router.post('/respond', authenticateToken, requireRole(['freelancer']), respondToInvitation);

// Submit interview feedback (Associate or Freelancer)
router.post('/feedback', authenticateToken, requireRole(['associate', 'freelancer']), submitFeedback);

// Update interview status (Associate or Freelancer)
router.put('/status', authenticateToken, requireRole(['associate', 'freelancer']), updateInterviewStatus);

// Get feedback received by freelancer (Freelancer only)
router.get('/my-feedback', authenticateToken, requireRole(['freelancer']), async (req, res) => {
  try {
    const freelancerUserId = req.user.user_id;
    
    logger.debug(`🎯 Freelancer ${freelancerUserId} requesting their interview feedback`);

    const result = await db.query(
      `SELECT i.interview_id, i.interview_type, i.scheduled_date, i.status,
              r.title AS request_title, a.company_name, a.contact_person AS associate_name, a.industry,
              fb.feedback_id, fb.technical_skills_rating, fb.communication_rating, fb.cultural_fit_rating,
              fb.overall_rating, fb.strengths, fb.areas_for_improvement, fb.detailed_feedback,
              fb.recommendation, fb.submitted_at AS feedback_date
       FROM "Interview" i
       JOIN "Freelancer" f ON i.freelancer_id = f.freelancer_id
       JOIN "Associate" a ON i.associate_id = a.associate_id
       JOIN "Associate_Freelancer_Request" r ON i.request_id = r.request_id
       LEFT JOIN "Interview_Feedback" fb ON fb.interview_id = i.interview_id AND fb.evaluator_type = 'associate'
       WHERE f.user_id = $1 AND i.status = 'completed'
       ORDER BY i.scheduled_date DESC`,
      [freelancerUserId]
    );

    const interviews = result.rows;
    const received = interviews.filter((interview) => interview.feedback_id);
    const recommended = (value) => received.filter((interview) => interview.recommendation === value).length;
    const feedbackSummary = {
      totalInterviews: interviews.length,
      feedbackReceived: received.length,
      averageRating: received.length
        ? Number((received.reduce((sum, interview) => sum + interview.overall_rating, 0) / received.length).toFixed(1))
        : 0,
      hireRecommendations: recommended('hire'),
      maybeRecommendations: recommended('maybe'),
      noHireRecommendations: recommended('no_hire')
    };

    return res.status(200).json({
      success: true,
      data: {
        interviews,
        summary: feedbackSummary
      }
    });

  } catch (error) {
    logger.error('❌ Error fetching freelancer feedback:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch interview feedback',
      error: error.message
    });
  }
});

// Get user notifications (for mobile app)
router.get('/notifications', authenticateToken, requireRole(['freelancer', 'associate']), async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { limit = 50 } = req.query;
    
    logger.debug(`📱 User ${userId} requesting notifications`);
    
    const notifications = await NotificationService.getUserNotifications(userId, parseInt(limit));
    
    return res.status(200).json({
      success: true,
      data: notifications
    });
  } catch (error) {
    logger.error('❌ Get notifications error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch notifications',
      error: error.message
    });
  }
});

// Mark notification as read
router.put('/notifications/:id/read', authenticateToken, requireRole(['freelancer', 'associate']), async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { id } = req.params;
    
    await NotificationService.markAsRead(id, userId);
    
    return res.status(200).json({
      success: true,
      message: 'Notification marked as read'
    });
  } catch (error) {
    logger.error('❌ Mark notification as read error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to mark notification as read',
      error: error.message
    });
  }
});

module.exports = router;
