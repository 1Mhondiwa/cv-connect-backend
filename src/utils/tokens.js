const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const createToken = (userId) =>
  jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1h' });

// The user id in a token, or null if the token is made up, changed or expired.
const userIdFrom = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET).userId;
  } catch {
    return null;
  }
};

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

// Compares in constant time. An unset secret matches nothing; it never means
// "no secret needed".
const matchesSecret = (given, expected) =>
  Boolean(expected) && typeof given === 'string' && crypto.timingSafeEqual(Buffer.from(hash(given)), Buffer.from(hash(expected)));

module.exports = { createToken, userIdFrom, hash, matchesSecret };
