const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const { allowedOrigins } = require('./config/origins');
const { handleErrors, handleNotFound } = require('./middleware/errors');
const routes = require('./routes');
const files = require('./routes/files');

const app = express();

// The host's proxy passes on the visitor's address, which the rate limits need
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
// Express leaves the body undefined when there is none
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

app.use('/api', routes);
app.use(files);

app.use(handleNotFound);
app.use(handleErrors);

module.exports = { app };
