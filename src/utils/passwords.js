const bcrypt = require('bcryptjs');

// The tests create many accounts and have nothing to protect.
const ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;

// The website shows the same rules while someone types.
const RULES = [
  [(password) => password.length >= 8, 'Password must be at least 8 characters long'],
  [(password) => /[A-Z]/.test(password), 'Password must contain at least one uppercase letter'],
  [(password) => /[a-z]/.test(password), 'Password must contain at least one lowercase letter'],
  [(password) => /\d/.test(password), 'Password must contain at least one number'],
  [(password) => /[^A-Za-z0-9\s]/.test(password), 'Password must contain at least one special character']
];

// The first rule a password breaks, or undefined if it is strong enough.
const passwordProblem = (password) => {
  const text = typeof password === 'string' ? password : '';
  return RULES.find(([passes]) => !passes(text))?.[1];
};

const hashPassword = (password) => bcrypt.hash(password, ROUNDS);

// Compared against when an account does not exist, so that the answer takes as
// long as it does for a real one and gives nothing away.
const NOBODY = bcrypt.hashSync('nobody', ROUNDS);
const passwordMatches = (password, hash) => bcrypt.compare(String(password), hash || NOBODY);

module.exports = { passwordProblem, hashPassword, passwordMatches };
