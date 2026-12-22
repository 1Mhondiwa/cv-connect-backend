// Browser origins allowed to call the API and open a live connection.
const allowedOrigins = [
  process.env.CLIENT_URL,
  process.env.MOBILE_URL,
  'http://localhost:3000', // Development fallback
  'http://localhost:3001'  // Alternative development port
].filter(Boolean); // Remove undefined values

module.exports = { allowedOrigins };
