// routes/adminAnalytics.js
// Everything the admin analytics screen shows, measured over one period.
const express = require('express');
const db = require('../config/database');
const logger = require('../utils/logger');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

const PERIODS = [7, 30, 90, 365];

// One row per day, with zeros on quiet days. $1 is the number of days.
const DAILY_ACTIVITY = `
  WITH days AS (
    SELECT generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, INTERVAL '1 day')::date AS day
  )
  SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
         COALESCE(u.freelancers, 0)::int AS freelancers,
         COALESCE(u.associates, 0)::int AS associates,
         COALESCE(c.uploads, 0)::int AS cv_uploads,
         COALESCE(m.messages, 0)::int AS messages,
         COALESCE(h.hires, 0)::int AS hires,
         COALESCE(v.desktop, 0)::int AS desktop_visits,
         COALESCE(v.mobile, 0)::int AS mobile_visits
  FROM days
  LEFT JOIN (
    SELECT created_at::date AS day, COUNT(*) FILTER (WHERE user_type = 'freelancer') AS freelancers,
           COUNT(*) FILTER (WHERE user_type = 'associate') AS associates
    FROM "User" WHERE created_at >= CURRENT_DATE - $1::int GROUP BY 1
  ) u ON u.day = days.day
  LEFT JOIN (
    SELECT upload_date::date AS day, COUNT(*) AS uploads
    FROM "CV" WHERE upload_date >= CURRENT_DATE - $1::int GROUP BY 1
  ) c ON c.day = days.day
  LEFT JOIN (
    SELECT sent_at::date AS day, COUNT(*) AS messages
    FROM "Message" WHERE sent_at >= CURRENT_DATE - $1::int GROUP BY 1
  ) m ON m.day = days.day
  LEFT JOIN (
    SELECT hire_date::date AS day, COUNT(*) AS hires
    FROM "Freelancer_Hire" WHERE hire_date >= CURRENT_DATE - $1::int GROUP BY 1
  ) h ON h.day = days.day
  LEFT JOIN (
    SELECT visit_date AS day, COUNT(DISTINCT session_id) FILTER (WHERE device_type = 'desktop') AS desktop,
           COUNT(DISTINCT session_id) FILTER (WHERE device_type IN ('mobile', 'tablet')) AS mobile
    FROM "Visitor_Tracking" WHERE visit_date >= CURRENT_DATE - $1::int GROUP BY 1
  ) v ON v.day = days.day
  ORDER BY days.day`;

const ACCOUNTS_BY_TYPE = 'SELECT user_type AS type, COUNT(*)::int AS count FROM "User" GROUP BY user_type ORDER BY count DESC';

// How many freelancers offer each skill, next to how many requests ask for it
const SKILLS = `
  WITH offered AS (
    SELECT LOWER(s.name) AS key, MIN(s.name) AS skill, COUNT(DISTINCT fs.freelancer_id) AS freelancers
    FROM "Freelancer_Skill" fs JOIN "Skill" s ON s.skill_id = fs.skill_id GROUP BY 1
  ), wanted AS (
    SELECT LOWER(TRIM(name)) AS key, MIN(TRIM(name)) AS skill, COUNT(DISTINCT request_id) AS requests
    FROM "Associate_Freelancer_Request", UNNEST(required_skills) AS name GROUP BY 1
  )
  SELECT COALESCE(o.skill, w.skill) AS skill, COALESCE(o.freelancers, 0)::int AS freelancers, COALESCE(w.requests, 0)::int AS requests
  FROM offered o FULL JOIN wanted w ON w.key = o.key
  ORDER BY COALESCE(w.requests, 0) DESC, COALESCE(o.freelancers, 0) DESC, 1
  LIMIT 10`;

const INTERVIEWS = `
  SELECT COUNT(DISTINCT i.interview_id)::int AS total,
         COUNT(DISTINCT i.interview_id) FILTER (WHERE i.status = 'completed')::int AS completed,
         COUNT(f.feedback_id) FILTER (WHERE f.recommendation = 'hire')::int AS hire,
         COUNT(f.feedback_id) FILTER (WHERE f.recommendation = 'maybe')::int AS maybe,
         COUNT(f.feedback_id) FILTER (WHERE f.recommendation = 'no_hire')::int AS no_hire,
         ROUND(AVG(f.technical_skills_rating), 1)::float AS technical,
         ROUND(AVG(f.communication_rating), 1)::float AS communication,
         ROUND(AVG(f.cultural_fit_rating), 1)::float AS cultural_fit,
         ROUND(AVG(f.overall_rating), 1)::float AS overall
  FROM "Interview" i
  LEFT JOIN "Interview_Feedback" f ON f.interview_id = i.interview_id AND f.evaluator_type = 'associate'
  WHERE i.scheduled_date >= CURRENT_DATE - $1::int`;

router.get('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const days = PERIODS.includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const [daily, accounts, skills, interviews] = await Promise.all([
      db.query(DAILY_ACTIVITY, [days]),
      db.query(ACCOUNTS_BY_TYPE),
      db.query(SKILLS),
      db.query(INTERVIEWS, [days])
    ]);
    return res.json({
      success: true,
      data: { days, daily: daily.rows, accounts: accounts.rows, skills: skills.rows, interviews: interviews.rows[0] }
    });
  } catch (error) {
    logger.error('Admin analytics error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load analytics' });
  }
});

module.exports = router;
