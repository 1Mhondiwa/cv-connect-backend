// Signing in, and everything about passwords
const { waitUntil } = require('@vercel/functions');
const crypto = require('crypto');
const db = require('../config/database');
const { DEMO_ACCOUNTS, refreshDemo } = require('./demo');
const { findUser } = require('./accounts');
const { sendEmail } = require('./mail');
const { badRequest, forbidden, notFound, unauthorized } = require('../utils/errors');
const { hashPassword, passwordMatches } = require('../utils/passwords');
const { createToken, hash } = require('../utils/tokens');

const start = async (userId) => {
  await db.query('UPDATE users SET last_login = NOW() WHERE user_id = $1', [userId]);
  return { token: createToken(userId), user: await findUser(userId) };
};

const signIn = async (email, password) => {
  const { rows: [user] } = await db.query(
    'SELECT user_id, hashed_password, is_active FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  );
  if (!(await passwordMatches(password, user?.hashed_password))) throw unauthorized('Invalid email or password');
  if (!user.is_active) throw forbidden('Account is inactive. Please contact admin.');
  return start(user.user_id);
};

// Lets a visitor try the app as an invented company or freelancer.
const signInToDemo = async (role) => {
  if (process.env.DEMO_DATA !== 'true' || !Object.hasOwn(DEMO_ACCOUNTS, role)) throw notFound('The demo is not available');
  await refreshDemo();
  const { rows: [user] } = await db.query('SELECT user_id FROM users WHERE email = $1', [DEMO_ACCOUNTS[role]]);
  return start(user.user_id);
};

const setPassword = async (userId, password) =>
  db.query(
    `UPDATE users SET hashed_password = $1, has_changed_temp_password = TRUE,
            reset_token_hash = NULL, reset_token_expires_at = NULL
     WHERE user_id = $2`,
    [await hashPassword(password), userId]
  );

const changePassword = async (userId, oldPassword, newPassword) => {
  const { rows: [user] } = await db.query('SELECT hashed_password FROM users WHERE user_id = $1', [userId]);
  if (!(await passwordMatches(oldPassword, user.hashed_password))) throw badRequest('The current password is not correct');
  await setPassword(userId, newPassword);
};

// Returns the token, or undefined when there is no such account. Only a hash is
// stored, so reading the database is not enough to take over an account.
const requestReset = async (email) => {
  const token = crypto.randomBytes(32).toString('hex');
  const { rowCount } = await db.query(
    `UPDATE users SET reset_token_hash = $1, reset_token_expires_at = NOW() + INTERVAL '1 hour'
     WHERE LOWER(email) = LOWER($2)`,
    [hash(token), email]
  );
  if (rowCount === 0) return undefined;
  // The answer must not take longer when the account exists, so the email is
  // sent after it.
  waitUntil(sendEmail({
    to: email,
    subject: 'Reset your CV Connect password',
    text: `Someone asked to reset the password for this CV Connect account.

Choose a new password here, within one hour:
${process.env.CLIENT_URL}/reset-password?token=${token}

If this wasn't you, you can ignore this email.`
  }));
  return token;
};

const resetPassword = async (token, password) => {
  const { rows: [user] } = await db.query(
    'SELECT user_id FROM users WHERE reset_token_hash = $1 AND reset_token_expires_at > NOW()',
    [hash(token)]
  );
  if (!user) throw badRequest('This reset link is not valid any more. Please ask for a new one.');
  await setPassword(user.user_id, password);
};

module.exports = { start, signIn, signInToDemo, changePassword, requestReset, resetPassword };
