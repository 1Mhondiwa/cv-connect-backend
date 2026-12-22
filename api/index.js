// Runs the API on Vercel, which sends every request here (see vercel.json).
const { server } = require('../src/httpServer');

module.exports = server;
