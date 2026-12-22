// Companies that ask for an account
const db = require('../config/database');
const { createAssociate } = require('./accounts');
const { sendEmail } = require('./mail');
const { conflict, notFound } = require('../utils/errors');

const submit = async (application) => {
  const { rows } = await db.query(
    `INSERT INTO associate_applications (email, company_name, industry, contact_person, phone, address, website, request_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (LOWER(email)) WHERE status = 'pending' DO NOTHING
     RETURNING request_id, email, company_name`,
    [application.email, application.company_name, application.industry, application.contact_person,
      application.phone, application.address, application.website, application.request_reason]
  );
  if (rows.length === 0) throw conflict('We already have an application from this email and will answer it soon');
  return rows[0];
};

const listAll = async () => {
  const { rows } = await db.query('SELECT * FROM associate_applications ORDER BY created_at DESC');
  return rows;
};

const tellApplicant = (application) =>
  sendEmail({
    to: application.email,
    subject: 'Your CV Connect account is ready',
    text: `Hello ${application.contact_person},

Your company account has been approved. The CV Connect team will share your temporary password with you, or you can choose your own here:
${process.env.CLIENT_URL}/forgot-password

Then sign in at ${process.env.CLIENT_URL}/login`
  });

// Approving creates the company's account with a temporary password.
const review = async (requestId, staffId, { status, notes, password }) => {
  const reviewed = await db.transaction(async (client) => {
    const { rows: [application] } = await client.query(
      'SELECT * FROM associate_applications WHERE request_id = $1 FOR UPDATE',
      [requestId]
    );
    if (!application) throw notFound('Application not found');
    if (application.status !== 'pending') throw conflict('This application has already been reviewed');
    if (status === 'approved') await createAssociate(client, application, password);
    const { rows } = await client.query(
      `UPDATE associate_applications SET status = $1, reviewed_by = $2, review_notes = $3, reviewed_at = NOW()
       WHERE request_id = $4 RETURNING *`,
      [status, staffId, notes, requestId]
    );
    return rows[0];
  });
  if (status === 'approved') tellApplicant(reviewed);
  return reviewed;
};

module.exports = { submit, listAll, review };
