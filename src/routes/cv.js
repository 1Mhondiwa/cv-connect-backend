const { Router } = require('express');
const { readCvLimiter } = require('../middleware/rateLimit');
const { acceptCvWithoutSaving } = require('../middleware/upload');
const { requireFile } = require('../middleware/validate');
const cvs = require('../services/cvs');

const router = Router();

router.post('/read', readCvLimiter, acceptCvWithoutSaving, requireFile('Please choose a file'), async (req, res) => {
  res.json({ success: true, cv: await cvs.preview(req.file) });
});

module.exports = router;
