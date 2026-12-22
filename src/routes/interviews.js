const { body } = require('express-validator');
const { Router } = require('express');
const interviews = require('../controllers/interviews');
const { authenticate, requireRole } = require('../middleware/auth');
const { oneOf, required, validate, wholeNumber } = require('../middleware/validate');
const { TYPES } = require('../services/interviews');

const router = Router();
router.use(authenticate, requireRole('associate', 'freelancer'));

const interviewId = required('interview_id', 'Interview');
const rating = (field) => body(field).optional({ values: 'falsy' }).isInt({ min: 1, max: 5 }).withMessage('Ratings go from 1 to 5');

router.get('/', interviews.list);
router.post(
  '/schedule',
  requireRole('associate'),
  validate(
    required('request_id', 'Request'),
    required('freelancer_id', 'Freelancer'),
    oneOf('interview_type', TYPES).optional({ values: 'falsy' }),
    body('scheduled_date').isISO8601().withMessage('Please choose a date and time'),
    wholeNumber('duration_minutes', 'Duration')
  ),
  interviews.schedule
);
router.post('/respond', requireRole('freelancer'), validate(interviewId, oneOf('response', ['accepted', 'declined'])), interviews.respond);
router.put('/status', validate(interviewId, oneOf('status', ['in_progress', 'completed', 'cancelled'])), interviews.changeStatus);

router.post(
  '/feedback',
  validate(
    interviewId,
    required('overall_rating', 'An overall rating'),
    ['overall_rating', 'technical_skills_rating', 'communication_rating', 'cultural_fit_rating'].map(rating),
    oneOf('recommendation', ['hire', 'maybe', 'no_hire'])
  ),
  interviews.addFeedback
);
router.get('/my-feedback', requireRole('freelancer'), interviews.listMyFeedback);

router.get('/notifications', interviews.listNotifications);
router.put('/notifications/:id/read', interviews.markNotificationRead);

module.exports = router;
