require('dotenv').config({ quiet: true });

const REQUIRED = ['JWT_SECRET', 'CLIENT_URL'];

// Stops a badly configured server at the start, not at the first request.
const checkEnv = () => {
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (!process.env.DATABASE_URL && !process.env.DB_HOST) missing.push('DATABASE_URL');
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(', ')}. See .env.example.`);
};

module.exports = { checkEnv };
