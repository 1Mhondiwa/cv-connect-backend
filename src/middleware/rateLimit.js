const rateLimit = require('express-rate-limit');

const limiter = (options) =>
  rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    // The tests sign in far more often than a person does
    skip: () => process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMITS,
    message: { success: false, message: 'Too many attempts. Please wait a few minutes and try again.' },
    ...options
  });

// Guessing a password or a secret key gets slow after a few failures.
const signInLimiter = limiter({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true });
// Public forms that create records or send email
const publicFormLimiter = limiter({ windowMs: 60 * 60 * 1000, limit: 10 });
// Page views are frequent, but not this frequent
const visitLimiter = limiter({ windowMs: 60 * 1000, limit: 60 });

module.exports = { signInLimiter, publicFormLimiter, visitLimiter };
