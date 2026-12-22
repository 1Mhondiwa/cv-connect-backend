const { body } = require('express-validator');
const { Router } = require('express');
const { visitLimiter } = require('../middleware/rateLimit');
const { oneOf, required, validate } = require('../middleware/validate');
const visits = require('../services/visits');

const router = Router();

router.post(
  '/track',
  visitLimiter,
  validate(
    required('session_id', 'Session').isLength({ max: 100 }),
    oneOf('device_type', ['desktop', 'mobile']),
    required('page_visited', 'Page').isLength({ max: 255 }),
    body('referrer').customSanitizer((value) => value && String(value).slice(0, 255))
  ),
  async (req, res) => {
    await visits.record(req.body);
    res.status(201).json({ success: true });
  }
);

module.exports = router;
