const accounts = require('../services/accounts');
const { userIdFrom } = require('../utils/tokens');
const { forbidden, unauthorized } = require('../utils/errors');

// Finds out who is asking and puts them in req.user.
const authenticate = async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw unauthorized('Authentication required');
  const user = await accounts.findUser(userIdFrom(token));
  if (!user) throw unauthorized('Your session has ended. Please sign in again.');
  if (!user.is_active) throw forbidden('Account is inactive. Please contact admin.');
  req.user = user;
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.user_type)) throw forbidden('You do not have access to this');
  next();
};

// People who run CV Connect. ECS employees do the same work as administrators.
const requireStaff = requireRole('admin', 'ecs_employee');

module.exports = { authenticate, requireRole, requireStaff };
