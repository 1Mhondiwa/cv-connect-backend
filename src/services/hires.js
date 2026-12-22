const db = require('../config/database');
const talentRequests = require('./talentRequests');
const { removeFile } = require('./files');
const { badRequest, conflict, notFound } = require('../utils/errors');
const { signUploadPath, withSignedContracts } = require('../utils/fileLinks');
const logger = require('../utils/logger');

const COLUMNS = `
  h.hire_id, h.hire_date, h.project_title, h.project_description, h.agreed_rate, h.rate_type, h.start_date,
  h.expected_end_date, h.actual_end_date, h.status, h.contract_pdf_path, h.signed_contract_pdf_path,
  h.signed_contract_uploaded_at`;

// Contracts end by themselves on their last day.
const completeExpired = async () => {
  const { rowCount } = await db.query(
    `UPDATE hires SET status = 'completed', actual_end_date = expected_end_date
     WHERE status = 'active' AND expected_end_date < CURRENT_DATE`
  );
  if (rowCount > 0) logger.info(`Completed ${rowCount} contracts that reached their end date`);
};

const formatDay = (day) =>
  new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Refuses dates that overlap a running contract. The other project belongs to
// another company, so only its end date is mentioned.
const checkIsFree = async (client, freelancerId, startDate, endDate) => {
  const { rows: [other] } = await client.query(
    `SELECT expected_end_date FROM hires
     WHERE freelancer_id = $1 AND status = 'active'
       AND COALESCE(expected_end_date, 'infinity') >= COALESCE($2::date, CURRENT_DATE)
       AND COALESCE(start_date, hire_date::date) <= COALESCE($3::date, 'infinity')
     ORDER BY expected_end_date DESC NULLS FIRST LIMIT 1`,
    [freelancerId, startDate, endDate]
  );
  if (!other) return;
  throw badRequest(other.expected_end_date
    ? `This freelancer is working on another project until ${formatDay(other.expected_end_date)}. Please choose a later start date.`
    : 'This freelancer is working on another project that has no end date yet.');
};

const hire = (associateId, details, contractFilename) =>
  db.transaction(async (client) => {
    const { request_id: requestId, freelancer_id: freelancerId } = details;
    await talentRequests.findOwn(associateId, requestId, client);
    await talentRequests.checkRecommended(requestId, freelancerId, client);
    // Two companies hiring the same person at once have to take turns
    await client.query('SELECT 1 FROM freelancers WHERE freelancer_id = $1 FOR UPDATE', [freelancerId]);
    const { rowCount: isHired } = await client.query(
      `SELECT 1 FROM hires WHERE request_id = $1 AND freelancer_id = $2 AND status = 'active'`,
      [requestId, freelancerId]
    );
    if (isHired) throw conflict('This freelancer is already hired for this request');
    await checkIsFree(client, freelancerId, details.start_date, details.expected_end_date);

    const { rows: [created] } = await client.query(
      `INSERT INTO hires (request_id, associate_id, freelancer_id, project_title, project_description,
                          agreed_rate, rate_type, start_date, expected_end_date, contract_pdf_path)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING hire_id, project_title, hire_date`,
      [requestId, associateId, freelancerId, details.project_title, details.project_description, details.agreed_rate,
        details.rate_type || 'hourly', details.start_date, details.expected_end_date, `/uploads/contracts/${contractFilename}`]
    );
    await talentRequests.saveResponse(client, requestId, freelancerId, 'hired', null);
    await client.query(`UPDATE talent_requests SET status = 'completed', completed_at = NOW() WHERE request_id = $1`, [requestId]);
    return created;
  });

const listForAssociate = async (associateId) => {
  const { rows } = await db.query(
    `SELECT ${COLUMNS}, f.first_name, f.last_name, f.phone, f.profile_picture_url, u.email AS freelancer_email
     FROM hires h
     JOIN freelancers f ON f.freelancer_id = h.freelancer_id
     JOIN users u ON u.user_id = f.user_id
     WHERE h.associate_id = $1 ORDER BY h.hire_date DESC`,
    [associateId]
  );
  return rows.map(withSignedContracts);
};

const listForFreelancer = async (freelancerId) => {
  const { rows } = await db.query(
    `SELECT ${COLUMNS}, a.company_name, a.contact_person AS company_contact, a.industry, a.website, a.phone, a.address,
            u.email AS company_email
     FROM hires h
     JOIN associates a ON a.associate_id = h.associate_id
     JOIN users u ON u.user_id = a.user_id
     WHERE h.freelancer_id = $1 ORDER BY h.hire_date DESC`,
    [freelancerId]
  );
  return rows.map(withSignedContracts);
};

const saveSignedContract = async (freelancerId, hireId, filename) => {
  const path = `/uploads/signed_contracts/${filename}`;
  const { rows: [hired] } = await db.query(
    'SELECT signed_contract_pdf_path FROM hires WHERE hire_id = $1 AND freelancer_id = $2',
    [hireId, freelancerId]
  );
  if (!hired) throw notFound('Contract not found');
  await db.query('UPDATE hires SET signed_contract_pdf_path = $1, signed_contract_uploaded_at = NOW() WHERE hire_id = $2', [path, hireId]);
  await removeFile('signed_contracts', hired.signed_contract_pdf_path);
  return signUploadPath(path);
};

const listRecent = async () => {
  const { rows } = await db.query(
    `SELECT h.hire_id, h.hire_date, h.project_title, h.status, a.company_name, a.contact_person AS associate_name,
            u.email AS associate_email, f.first_name AS freelancer_first_name, f.last_name AS freelancer_last_name,
            f.headline AS freelancer_role
     FROM hires h
     JOIN associates a ON a.associate_id = h.associate_id
     JOIN users u ON u.user_id = a.user_id
     JOIN freelancers f ON f.freelancer_id = h.freelancer_id
     ORDER BY h.hire_date DESC LIMIT 20`
  );
  return rows;
};

const count = async () => {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS total_hires,
            COUNT(*) FILTER (WHERE hire_date >= CURRENT_DATE - 7)::int AS recent_hires,
            COUNT(*) FILTER (WHERE status = 'active')::int AS active_projects
     FROM hires`
  );
  return rows[0];
};

module.exports = {
  completeExpired, hire, listForAssociate, listForFreelancer, saveSignedContract, listRecent, count
};
