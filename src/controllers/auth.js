const accounts = require('../services/accounts');
const activities = require('../services/activities');
const sessions = require('../services/sessions');
const { forbidden } = require('../utils/errors');
const { matchesSecret } = require('../utils/tokens');

const register = async (req, res) => {
  const session = await sessions.start(await accounts.createFreelancer(req.body));
  res.status(201).json({ success: true, message: 'Your account was created', ...session });
};

const login = async (req, res) => {
  const session = await sessions.signIn(req.body.email, req.body.password);
  res.json({ success: true, message: 'Login successful', ...session });
};

const loginToDemo = async (req, res) => {
  res.json({ success: true, message: 'Login successful', ...(await sessions.signInToDemo(req.body.role)) });
};

const verify = (req, res) => {
  res.json({ success: true, user: req.user });
};

const changePassword = async (req, res) => {
  await sessions.changePassword(req.user.user_id, req.body.oldPassword, req.body.newPassword);
  await activities.record(req.user, 'Password Changed');
  res.json({ success: true, message: 'Password changed' });
};

// The answer is the same whether or not the account exists.
const requestReset = async (req, res) => {
  const token = await sessions.requestReset(req.body.email);
  res.json({
    success: true,
    message: 'If your email exists in our system, you will receive a password reset link',
    // Without email on a laptop, this is the only way to try it
    ...(token && ['development', 'test'].includes(process.env.NODE_ENV) && { debug: { reset_token: token } })
  });
};

const resetPassword = async (req, res) => {
  await sessions.resetPassword(req.body.token, req.body.password);
  res.json({ success: true, message: 'Password updated successfully' });
};

const createAdmin = async (req, res) => {
  if (!matchesSecret(req.body.secretKey, process.env.ADMIN_SECRET_KEY)) throw forbidden('Invalid secret key');
  await accounts.createAdmin(req.body);
  res.status(201).json({ success: true, message: 'Administrator created' });
};

const createEmployee = async (req, res) => {
  if (!matchesSecret(req.body.secretKey, process.env.ECS_EMPLOYEE_SECRET_KEY)) throw forbidden('Invalid secret key');
  await accounts.createEmployee(req.body);
  res.status(201).json({ success: true, message: 'Staff account created' });
};

module.exports = {
  register, login, loginToDemo, verify, changePassword, requestReset, resetPassword, createAdmin, createEmployee
};
