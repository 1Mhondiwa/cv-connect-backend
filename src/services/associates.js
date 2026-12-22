const db = require('../config/database');
const { describePage } = require('../utils/pages');

const COLUMNS = `
  a.associate_id, a.user_id, a.company_name, a.industry, a.contact_person, a.phone, a.address, a.website,
  a.profile_picture_url, u.email, u.created_at, u.last_login, u.is_active`;

const FROM = 'FROM associates a JOIN users u ON u.user_id = a.user_id';

const getProfile = async (associateId) => {
  const { rows } = await db.query(`SELECT ${COLUMNS} ${FROM} WHERE a.associate_id = $1`, [associateId]);
  return rows[0];
};

const updateProfile = async (associateId, { industry, contact_person, phone, address, website }) => {
  await db.query(
    `UPDATE associates SET industry = $1, contact_person = $2, phone = $3, address = $4, website = $5
     WHERE associate_id = $6`,
    [industry, contact_person, phone, address, website, associateId]
  );
};

const listAll = async () => {
  const { rows } = await db.query(`SELECT ${COLUMNS} ${FROM} ORDER BY a.associate_id DESC`);
  return rows;
};

// What a freelancer may know about a company before they work together
const search = async ({ keyword, industry }, page) => {
  const where = `
    WHERE u.is_active
      AND ($1::text IS NULL OR concat_ws(' ', a.company_name, a.contact_person, a.industry) ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR a.industry ILIKE '%' || $2 || '%')`;
  const values = [keyword || null, industry || null];
  const [{ rows }, { rows: [{ total }] }] = await Promise.all([
    db.query(
      `SELECT a.associate_id, a.company_name, a.contact_person, a.industry, a.website, a.profile_picture_url
       ${FROM} ${where} ORDER BY a.company_name LIMIT $3 OFFSET $4`,
      [...values, page.limit, page.offset]
    ),
    db.query(`SELECT COUNT(*)::int AS total ${FROM} ${where}`, values)
  ]);
  return { associates: rows, pagination: describePage(page, total) };
};

module.exports = { getProfile, updateProfile, listAll, search };
