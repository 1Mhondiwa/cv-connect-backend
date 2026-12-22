const db = require('../config/database');
const { notFound } = require('../utils/errors');
const { withSignedCv } = require('../utils/fileLinks');
const { describePage } = require('../utils/pages');
const { emitToUsers } = require('../utils/liveEvents');

// What companies and the freelancer may see. Staff notes are not in here.
const PUBLIC_COLUMNS = `
  f.freelancer_id, f.user_id, f.first_name, f.last_name, f.phone, f.address, f.headline, f.summary, f.current_status,
  f.years_experience, f.hourly_rate, f.linkedin_url, f.github_url, f.profile_picture_url, f.availability_status,
  f.is_approved, f.approval_date, u.email, u.created_at`;

const STAFF_COLUMNS = `${PUBLIC_COLUMNS}, f.admin_notes, u.last_login, u.is_active`;

// Lists that belong to one freelancer, as JSON, so one query fetches it all
const SKILLS = `(
  SELECT COALESCE(json_agg(json_build_object(
    'freelancer_skill_id', fs.freelancer_skill_id, 'skill_id', s.skill_id, 'skill_name', s.name,
    'proficiency_level', fs.proficiency_level, 'years_experience', fs.years_experience
  ) ORDER BY s.name), '[]')
  FROM freelancer_skills fs JOIN skills s ON s.skill_id = fs.skill_id
  WHERE fs.freelancer_id = f.freelancer_id
) AS skills`;

const COMPLETED_JOBS = `(
  SELECT COALESCE(json_agg(json_build_object(
    'hire_id', h.hire_id, 'project_title', h.project_title, 'start_date', h.start_date,
    'actual_end_date', h.actual_end_date, 'company_industry', a.industry
  ) ORDER BY h.actual_end_date DESC), '[]')
  FROM hires h JOIN associates a ON a.associate_id = h.associate_id
  WHERE h.freelancer_id = f.freelancer_id AND h.status = 'completed'
) AS completed_jobs`;

const FROM = 'FROM freelancers f JOIN users u ON u.user_id = f.user_id';

const getProfile = async (freelancerId, { forStaff = false } = {}) => {
  const { rows: [profile] } = await db.query(
    `SELECT ${forStaff ? STAFF_COLUMNS : PUBLIC_COLUMNS}, ${SKILLS}, ${COMPLETED_JOBS}, to_jsonb(cv) AS cv
     ${FROM} LEFT JOIN cvs cv ON cv.freelancer_id = f.freelancer_id
     WHERE f.freelancer_id = $1`,
    [freelancerId]
  );
  if (!profile) throw notFound('Freelancer not found');
  return { ...profile, cv: withSignedCv(profile.cv) };
};

const updateProfile = async (freelancerId, profile) => {
  await db.query(
    `UPDATE freelancers
     SET first_name = $1, last_name = $2, phone = $3, address = $4, years_experience = $5, summary = $6,
         headline = $7, current_status = $8, linkedin_url = $9, github_url = $10, hourly_rate = $11
     WHERE freelancer_id = $12`,
    [profile.first_name, profile.last_name, profile.phone, profile.address, profile.years_experience, profile.summary,
      profile.headline, profile.current_status, profile.linkedin_url, profile.github_url, profile.hourly_rate, freelancerId]
  );
};

const setAvailability = async (user, status) => {
  await db.query('UPDATE freelancers SET availability_status = $1 WHERE freelancer_id = $2', [status, user.freelancer_id]);
  emitToUsers([user.user_id], 'availability_updated', { user_id: user.user_id, availability_status: status });
};

// Each filter is skipped when its value is null.
const WHERE = `
  WHERE u.is_active
    AND ($1::text IS NULL OR concat_ws(' ', f.first_name, f.last_name, f.headline, f.summary) ILIKE '%' || $1 || '%')
    AND ($2::int IS NULL OR f.years_experience >= $2)
    AND ($3::int IS NULL OR f.years_experience <= $3)
    AND ($4::text IS NULL OR f.address ILIKE '%' || $4 || '%')
    AND ($5::text[] IS NULL OR EXISTS (
      SELECT 1 FROM freelancer_skills fs JOIN skills s ON s.skill_id = fs.skill_id
      WHERE fs.freelancer_id = f.freelancer_id AND s.name ILIKE ANY ($5)
    ))
    AND ($6::text IS NULL OR f.availability_status = $6)
    AND ($7::boolean IS NULL OR f.is_approved = $7)`;

const search = async (filters, page, { forStaff = false } = {}) => {
  const values = [
    filters.keyword || null, filters.minExperience || null, filters.maxExperience || null, filters.location || null,
    filters.skills?.length ? filters.skills.map((skill) => `%${skill}%`) : null,
    filters.availability || null, filters.isApproved ?? null
  ];
  const [{ rows }, { rows: [{ total }] }] = await Promise.all([
    db.query(
      `SELECT ${forStaff ? STAFF_COLUMNS : PUBLIC_COLUMNS}, ${SKILLS}, ${COMPLETED_JOBS} ${FROM} ${WHERE}
       ORDER BY f.years_experience DESC NULLS LAST, f.freelancer_id DESC LIMIT $8 OFFSET $9`,
      [...values, page.limit, page.offset]
    ),
    db.query(`SELECT COUNT(*)::int AS total ${FROM} ${WHERE}`, values)
  ]);
  return { freelancers: rows, pagination: describePage(page, total) };
};

const approve = async (freelancerId, staffId) => {
  const { rowCount } = await db.query(
    'UPDATE freelancers SET is_approved = TRUE, approval_date = NOW(), approved_by = $1 WHERE freelancer_id = $2',
    [staffId, freelancerId]
  );
  if (rowCount === 0) throw notFound('Freelancer not found');
};

const setNotes = async (freelancerId, notes) => {
  const { rowCount } = await db.query('UPDATE freelancers SET admin_notes = $1 WHERE freelancer_id = $2', [notes, freelancerId]);
  if (rowCount === 0) throw notFound('Freelancer not found');
};

module.exports = { getProfile, updateProfile, setAvailability, search, approve, setNotes };
