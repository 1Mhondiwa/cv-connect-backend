// middleware/protection.js
const rateLimit = require('express-rate-limit');
const logger = require('../utils/logger');

const limiter = (options) =>
  rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMITS,
    message: { success: false, message: 'Too many attempts. Please wait a few minutes and try again.' },
    ...options
  });

// Guessing a password or a secret key gets slow after a few failures.
const signInLimiter = limiter({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true });
// Public forms that create records or send email.
const publicFormLimiter = limiter({ windowMs: 60 * 60 * 1000, limit: 10 });

// Database and server details belong in the log, not in the response.
const hideInternalErrors = (req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 500 && process.env.NODE_ENV === 'production' && body && typeof body === 'object') {
      const { error: _error, detail: _detail, details: _details, ...safe } = body;
      return json(safe);
    }
    return json(body);
  };
  next();
};

const handleErrors = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  // Multer reports a file that is too large or unexpected this way.
  const status = error.status || error.statusCode || (error.name === 'MulterError' ? 400 : 500);
  if (status >= 500) logger.error(`${req.method} ${req.path} failed:`, error);
  return res.status(status).json({
    success: false,
    message: status < 500 ? error.message : 'Internal server error'
  });
};

module.exports = { signInLimiter, publicFormLimiter, hideInternalErrors, handleErrors };
