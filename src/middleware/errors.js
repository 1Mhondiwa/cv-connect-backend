const logger = require('../utils/logger');
const { HttpError, badRequest, conflict, notFound } = require('../utils/errors');
const { removeUpload } = require('../services/files');

// What PostgreSQL refuses because of what was sent, not because of a fault here
const FROM_POSTGRES = {
  '22P02': () => badRequest('One of the values has the wrong format'),
  '22001': () => badRequest('One of the values is too long'),
  '22003': () => badRequest('One of the numbers is too large'),
  '22007': () => badRequest('One of the dates is not valid'),
  '22008': () => badRequest('One of the dates is not valid'),
  '23503': () => badRequest('Something this refers to does not exist'),
  '23505': () => conflict('This already exists'),
  '23514': () => badRequest('One of the values is not allowed')
};

const toHttpError = (error) => {
  if (error instanceof HttpError) return error;
  if (error.name === 'MulterError') return badRequest(error.message);
  // Express reports a broken JSON body or a body that is too large this way
  if (error.expose && error.status) return new HttpError(error.status, error.message);
  return FROM_POSTGRES[error.code]?.();
};

const handleNotFound = () => {
  throw notFound('Not found');
};

// Every error ends up here. Details of unexpected ones belong in the log.
const handleErrors = async (error, req, res, next) => {
  if (res.headersSent) return next(error);
  // A file that came with a refused request is of no use to anyone
  await removeUpload(req.file);
  const known = toHttpError(error);
  if (!known) logger.error(`${req.method} ${req.path} failed:`, error);
  return res.status(known?.status || 500).json({
    success: false,
    message: known?.message || 'Internal server error',
    ...(known?.details && { errors: known.details })
  });
};

module.exports = { handleNotFound, handleErrors };
