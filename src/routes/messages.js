const { Router } = require('express');
const messages = require('../controllers/messages');
const { authenticate, requireRole } = require('../middleware/auth');
const { required, validate } = require('../middleware/validate');

const router = Router();
router.use(authenticate, requireRole('associate', 'freelancer'));

router.get('/unread-count', messages.countUnread);
router.get('/conversations', messages.listConversations);
router.post('/conversations', messages.openConversation);
router.get('/conversations/:id/messages', messages.listMessages);
router.post('/conversations/:id/messages', validate(required('content', 'Message')), messages.send);
router.put('/conversations/:id/read', messages.markRead);
router.delete('/messages/:id', messages.remove);

module.exports = router;
