const { Router } = require('express');

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'OK', uptime: Math.round(process.uptime()) });
});

router.use('/auth', require('./auth'));
router.use('/freelancer', require('./freelancer'));
router.use('/associate', require('./associate'));
router.use('/admin', require('./admin'));
router.use('/associate-request', require('./applications'));
router.use('/search', require('./search'));
router.use('/hiring', require('./hiring'));
router.use('/interview', require('./interviews'));
router.use('/message', require('./messages'));
router.use('/cv', require('./cv'));
router.use('/visitor', require('./visits'));
router.use('/jobs', require('./jobs'));

module.exports = router;
