// routes/adminReports.js
// The admin report. Every number is counted or measured when it is asked for.
const express = require('express');
const db = require('../config/database');
const logger = require('../utils/logger');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

const one = async (sql) => (await db.query(sql)).rows[0];

// Words worth a second look. A match is a prompt to read, not a verdict.
const WATCHED_WORDS = 'spam|scam|phishing|abuse|harass|bank details|gift card';

router.get('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const started = process.hrtime.bigint();
    await db.query('SELECT 1');
    const databaseMs = Number(process.hrtime.bigint() - started) / 1e6;

    const [accounts, hiring, messages, storage, watched] = await Promise.all([
      one(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE user_type = 'freelancer')::int AS freelancers,
                  COUNT(*) FILTER (WHERE user_type = 'associate')::int AS associates,
                  COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_30d,
                  COUNT(*) FILTER (WHERE last_login >= NOW() - INTERVAL '7 days')::int AS active_7d
           FROM "User" WHERE is_active`),
      one(`SELECT (SELECT COUNT(*) FROM "Associate_Freelancer_Request")::int AS requests,
                  (SELECT COUNT(DISTINCT request_id) FROM "Freelancer_Recommendation")::int AS requests_answered,
                  (SELECT COUNT(*) FROM "Interview")::int AS interviews,
                  (SELECT COUNT(*) FROM "Interview" WHERE status = 'completed')::int AS interviews_completed,
                  (SELECT COUNT(*) FROM "Freelancer_Hire")::int AS hires,
                  (SELECT COUNT(*) FROM "Freelancer_Hire" WHERE status = 'active')::int AS active_contracts,
                  (SELECT ROUND((EXTRACT(EPOCH FROM PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY waited)) / 3600)::numeric, 1)::float
                   FROM (SELECT MIN(fr.created_at) - r.created_at AS waited
                         FROM "Associate_Freelancer_Request" r
                         JOIN "Freelancer_Recommendation" fr USING (request_id)
                         GROUP BY r.request_id) answered) AS median_hours_to_answer`),
      one(`SELECT COUNT(*) FILTER (WHERE sent_at >= CURRENT_DATE)::int AS today,
                  COUNT(*) FILTER (WHERE sent_at >= NOW() - INTERVAL '7 days')::int AS last_7d,
                  COUNT(*)::int AS last_30d,
                  COUNT(DISTINCT conversation_id)::int AS conversations_30d
           FROM "Message" WHERE sent_at >= NOW() - INTERVAL '30 days' AND NOT is_deleted`),
      one('SELECT pg_database_size(current_database())::float AS bytes'),
      db.query(
        `SELECT m.message_id, m.sent_at, LEFT(m.content, 160) AS excerpt, u.email AS sender_email, u.user_type AS sender_type
         FROM "Message" m JOIN "User" u ON m.sender_id = u.user_id
         WHERE m.sent_at >= NOW() - INTERVAL '30 days' AND NOT m.is_deleted AND m.content ~* $1
         ORDER BY m.sent_at DESC LIMIT 20`,
        [WATCHED_WORDS]
      )
    ]);

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        accounts,
        hiring,
        messages,
        system: {
          database_ms: Math.round(databaseMs * 10) / 10,
          database_mb: Math.round((storage.bytes / 1024 / 1024) * 10) / 10,
          memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          uptime_seconds: Math.round(process.uptime())
        },
        messages_to_review: watched.rows
      }
    });
  } catch (error) {
    logger.error('Admin report error:', error);
    return res.status(500).json({ success: false, message: 'Failed to build the report' });
  }
});

module.exports = router;
