// The same for every role, so each role's router includes it.
const { Router } = require('express');
const account = require('../controllers/account');
const { acceptPicture } = require('../middleware/upload');
const { requireFile } = require('../middleware/validate');

const router = Router();

router.get('/activity', account.listActivity);
router.post('/profile-image', acceptPicture, requireFile('Please choose a picture'), account.uploadPicture);
router.delete('/profile-image', account.removePicture);

module.exports = router;
