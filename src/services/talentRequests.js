// A company asks for someone, staff recommend people, the company answers.
const db = require('../config/database');
const { badRequest, conflict, notFound } = require('../utils/errors');
const { describePage } = require('../utils/pages');

const create = async (associateId, request) => {
  const { rows } = await db.query(
    `INSERT INTO talent_requests
       (associate_id, title, description, required_skills, min_experience, preferred_location, budget_range, urgency_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING request_id`,
    [associateId, request.title, request.description, request.required_skills, request.min_experience || 0,
      request.preferred_location, request.budget_range, request.urgency_level || 'normal']
  );
  return rows[0].request_id;
};

const COUNTS = `
  (SELECT COUNT(*)::int FROM recommendations WHERE request_id = r.request_id) AS recommendation_count,
  (SELECT COUNT(*)::int FROM recommendation_responses WHERE request_id = r.request_id) AS response_count`;

const listForAssociate = async (associateId) => {
  const { rows } = await db.query(
    `SELECT r.*, ${COUNTS} FROM talent_requests r WHERE r.associate_id = $1 ORDER BY r.created_at DESC`,
    [associateId]
  );
  return rows;
};

const listAll = async (status, page) => {
  const [{ rows }, { rows: [{ total }] }] = await Promise.all([
    db.query(
      `SELECT r.*, ${COUNTS}, a.company_name, a.contact_person, a.industry, u.email AS associate_email
       FROM talent_requests r
       JOIN associates a ON a.associate_id = r.associate_id
       JOIN users u ON u.user_id = a.user_id
       WHERE $1::text IS NULL OR r.status = $1
       ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`,
      [status, page.limit, page.offset]
    ),
    db.query('SELECT COUNT(*)::int AS total FROM talent_requests WHERE $1::text IS NULL OR status = $1', [status])
  ]);
  return { requests: rows, pagination: describePage(page, total) };
};

// The company's own request. Someone else's looks as if it did not exist.
const findOwn = async (associateId, requestId, client = db) => {
  const { rows } = await client.query(
    'SELECT * FROM talent_requests WHERE request_id = $1 AND associate_id = $2',
    [requestId, associateId]
  );
  if (rows.length === 0) throw notFound('Request not found');
  return rows[0];
};

const checkRecommended = async (requestId, freelancerId, client = db) => {
  const { rowCount } = await client.query(
    'SELECT 1 FROM recommendations WHERE request_id = $1 AND freelancer_id = $2',
    [requestId, freelancerId]
  );
  if (rowCount === 0) throw badRequest('This freelancer was not recommended for this request');
};

const listRecommendations = async (associateId, requestId) => {
  await findOwn(associateId, requestId);
  const { rows } = await db.query(
    `SELECT rec.recommendation_id, rec.request_id, rec.freelancer_id, rec.admin_notes, rec.is_highlighted, rec.created_at,
            f.first_name, f.last_name, f.headline, f.phone, f.availability_status, f.hourly_rate, f.years_experience,
            f.profile_picture_url, u.email, res.associate_response,
            (SELECT COALESCE(json_agg(json_build_object(
               'hire_id', h.hire_id, 'project_title', h.project_title, 'start_date', h.start_date, 'actual_end_date', h.actual_end_date
             ) ORDER BY h.actual_end_date DESC), '[]')
             FROM hires h WHERE h.freelancer_id = f.freelancer_id AND h.status = 'completed') AS completed_jobs
     FROM recommendations rec
     JOIN freelancers f ON f.freelancer_id = rec.freelancer_id
     JOIN users u ON u.user_id = f.user_id
     LEFT JOIN recommendation_responses res ON res.request_id = rec.request_id AND res.freelancer_id = rec.freelancer_id
     WHERE rec.request_id = $1
     ORDER BY rec.is_highlighted DESC, rec.created_at DESC, rec.recommendation_id`,
    [requestId]
  );
  return rows;
};

// Staff can change their mind until someone is hired. People who stay on the
// list keep the company's answer.
const recommend = (requestId, staffId, { freelancerIds, highlightedIds = [], notes }) =>
  db.transaction(async (client) => {
    const { rows: [request] } = await client.query(
      'SELECT status FROM talent_requests WHERE request_id = $1 FOR UPDATE',
      [requestId]
    );
    if (!request) throw notFound('Request not found');
    if (request.status === 'completed') throw conflict('Someone was already hired for this request');
    await client.query('DELETE FROM recommendations WHERE request_id = $1 AND freelancer_id <> ALL ($2)', [requestId, freelancerIds]);
    await client.query(
      `INSERT INTO recommendations (request_id, freelancer_id, admin_notes, is_highlighted)
       SELECT $1, id, $3, id = ANY ($4) FROM UNNEST($2::int[]) AS id
       ON CONFLICT (request_id, freelancer_id)
       DO UPDATE SET admin_notes = EXCLUDED.admin_notes, is_highlighted = EXCLUDED.is_highlighted`,
      [requestId, freelancerIds, notes, highlightedIds]
    );
    await client.query(
      `UPDATE talent_requests SET status = 'provided', reviewed_at = NOW(), reviewed_by = $1 WHERE request_id = $2`,
      [staffId, requestId]
    );
  });

const saveResponse = (client, requestId, freelancerId, response, notes) =>
  client.query(
    `INSERT INTO recommendation_responses (request_id, freelancer_id, associate_response, associate_notes)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (request_id, freelancer_id) DO UPDATE
     SET associate_response = EXCLUDED.associate_response, associate_notes = EXCLUDED.associate_notes, response_date = NOW()`,
    [requestId, freelancerId, response, notes]
  );

const respond = async (associateId, requestId, { freelancerId, response, notes }) => {
  await findOwn(associateId, requestId);
  await checkRecommended(requestId, freelancerId);
  await saveResponse(db, requestId, freelancerId, response, notes);
};

module.exports = {
  create, listForAssociate, listAll, findOwn, checkRecommended, listRecommendations, recommend, saveResponse, respond
};
