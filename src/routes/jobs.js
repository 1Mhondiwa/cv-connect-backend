// Called by the host's scheduler, which signs in with a secret of its own.
const { Router } = require('express');
const { runNightly } = require('../jobs/nightly');
const { unauthorized } = require('../utils/errors');
const { matchesSecret } = require('../utils/tokens');

const router = Router();

router.get('/nightly', async (req, res) => {
  if (!matchesSecret(req.get('Authorization')?.replace('Bearer ', ''), process.env.CRON_SECRET)) throw unauthorized('Not allowed');
  await runNightly();
  res.json({ success: true });
});

module.exports = router;
