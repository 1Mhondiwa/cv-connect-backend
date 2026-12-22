// The API and the live connection on one server, not listening yet. Every way
// of running it starts here.
const http = require('http');
const { checkEnv } = require('./config/env');

checkEnv();

const { app } = require('./app');
const { attachRealtime } = require('./realtime');

const server = http.createServer(app);
const io = attachRealtime(server);

module.exports = { io, server };
