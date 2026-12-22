// The admin report. Every number is counted or measured when it is asked for.
const db = require('../config/database');

const one = async (sql) => (await db.query(sql)).rows[0];

// Words worth a second look. A match is a prompt to read, not a verdict.
const WATCHED_WORDS = 'spam|scam|phishing|abuse|harass|bank details|gift card';

const timeDatabase = async () => {
  const started = performance.now();
  await db.query('SELECT 1');
  return performance.now() - started;
};

const oneDecimal = (number) => Math.round(number * 10) / 10;

const build = async () => {
  const databaseMs = await timeDatabase();
  const [accounts, hiring, messages, storage, watched] = await Promise.all([
    one(`SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE user_type = 'freelancer')::int AS freelancers,
                COUNT(*) FILTER (WHERE user_type = 'associate')::int AS associates,
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_30d,
                COUNT(*) FILTER (WHERE last_login >= NOW() - INTERVAL '7 days')::int AS active_7d
         FROM users WHERE is_active`),
    one(`SELECT (SELECT COUNT(*) FROM talent_requests)::int AS requests,
                (SELECT COUNT(DISTINCT request_id) FROM recommendations)::int AS requests_answered,
                (SELECT COUNT(*) FROM interviews)::int AS interviews,
                (SELECT COUNT(*) FROM interviews WHERE status = 'completed')::int AS interviews_completed,
                (SELECT COUNT(*) FROM hires)::int AS hires,
                (SELECT COUNT(*) FROM hires WHERE status = 'active')::int AS active_contracts,
                (SELECT ROUND((EXTRACT(EPOCH FROM PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY waited)) / 3600)::numeric, 1)::float
                 FROM (SELECT MIN(fr.created_at) - r.created_at AS waited
                       FROM talent_requests r
                       JOIN recommendations fr USING (request_id)
                       GROUP BY r.request_id) answered) AS median_hours_to_answer`),
    one(`SELECT COUNT(*) FILTER (WHERE sent_at >= CURRENT_DATE)::int AS today,
                COUNT(*) FILTER (WHERE sent_at >= NOW() - INTERVAL '7 days')::int AS last_7d,
                COUNT(*)::int AS last_30d,
                COUNT(DISTINCT conversation_id)::int AS conversations_30d
         FROM messages WHERE sent_at >= NOW() - INTERVAL '30 days'`),
    one('SELECT pg_database_size(current_database())::float AS bytes'),
    db.query(
      `SELECT m.message_id, m.sent_at, LEFT(m.content, 160) AS excerpt, u.email AS sender_email, u.user_type AS sender_type
       FROM messages m JOIN users u ON m.sender_id = u.user_id
       WHERE m.sent_at >= NOW() - INTERVAL '30 days' AND m.content ~* $1
       ORDER BY m.sent_at DESC LIMIT 20`,
      [WATCHED_WORDS]
    )
  ]);

  return {
    generated_at: new Date().toISOString(),
    accounts,
    hiring,
    messages,
    system: {
      database_ms: oneDecimal(databaseMs),
      database_mb: oneDecimal(storage.bytes / 1024 / 1024),
      memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      uptime_seconds: Math.round(process.uptime())
    },
    messages_to_review: watched.rows
  };
};

module.exports = { build };
