const db = require('../config/database');
const { conflict, notFound } = require('../utils/errors');
const { hashPassword } = require('../utils/passwords');

// The signed-in person as every app sees them. No password or reset token.
const findUser = async (userId) => {
  const { rows } = await db.query(
    `SELECT u.user_id, u.email, u.user_type, u.is_active, u.has_changed_temp_password, u.last_login, u.created_at,
            f.freelancer_id, a.associate_id, a.company_name, a.contact_person, a.industry,
            COALESCE(f.first_name, e.first_name) AS first_name,
            COALESCE(f.last_name, e.last_name) AS last_name,
            COALESCE(f.phone, a.phone, e.phone) AS phone,
            COALESCE(f.profile_picture_url, a.profile_picture_url, u.profile_picture_url) AS profile_picture_url
     FROM users u
     LEFT JOIN freelancers f ON f.user_id = u.user_id
     LEFT JOIN associates a ON a.user_id = u.user_id
     LEFT JOIN ecs_employees e ON e.user_id = u.user_id
     WHERE u.user_id = $1`,
    [userId]
  );
  return rows[0];
};

const createUser = async (client, { email, password, type, isTemporary = false }) => {
  const { rows } = await client.query(
    `INSERT INTO users (email, hashed_password, user_type, has_changed_temp_password)
     VALUES (LOWER($1), $2, $3, $4)
     ON CONFLICT (LOWER(email)) DO NOTHING RETURNING user_id`,
    [email, await hashPassword(password), type, !isTemporary]
  );
  if (rows.length === 0) throw conflict('An account with this email already exists');
  return rows[0].user_id;
};

const createFreelancer = ({ email, password, first_name, last_name, phone }) =>
  db.transaction(async (client) => {
    const userId = await createUser(client, { email, password, type: 'freelancer' });
    await client.query(
      'INSERT INTO freelancers (user_id, first_name, last_name, phone) VALUES ($1, $2, $3, $4)',
      [userId, first_name, last_name, phone]
    );
    return userId;
  });

const createAdmin = ({ email, password }) => createUser(db, { email, password, type: 'admin' });

const createEmployee = ({ email, password, first_name, last_name, phone, department, position }) =>
  db.transaction(async (client) => {
    const userId = await createUser(client, { email, password, type: 'ecs_employee' });
    await client.query(
      `INSERT INTO ecs_employees (user_id, first_name, last_name, phone, department, position)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, first_name, last_name, phone, department, position]
    );
    return userId;
  });

// The company must replace this password when it first signs in.
const createAssociate = async (client, application, password) => {
  const userId = await createUser(client, { email: application.email, password, type: 'associate', isTemporary: true });
  await client.query(
    `INSERT INTO associates (user_id, company_name, industry, contact_person, phone, address, website)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [userId, application.company_name, application.industry, application.contact_person,
      application.phone, application.address, application.website]
  );
};

const toggleActive = async (userId) => {
  const { rows } = await db.query('UPDATE users SET is_active = NOT is_active WHERE user_id = $1 RETURNING is_active', [userId]);
  if (rows.length === 0) throw notFound('User not found');
  return rows[0].is_active;
};

module.exports = { findUser, createFreelancer, createAdmin, createEmployee, createAssociate, toggleActive };
