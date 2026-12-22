const { body, validationResult } = require('express-validator');
const { badRequest } = require('../utils/errors');
const { passwordProblem } = require('../utils/passwords');

const checkResult = (req, res, next) => {
  const errors = validationResult(req).array().map(({ path, msg }) => ({ path, msg }));
  if (errors.length > 0) throw badRequest(errors[0].msg, errors);
  next();
};

// A form field that was left empty arrives as ''. It means "no value".
const emptyToNull = (req, res, next) => {
  for (const [name, value] of Object.entries(req.body)) {
    if (value === '') req.body[name] = null;
  }
  next();
};

// Runs the rules a route needs, and answers 400 with every problem found.
const validate = (...rules) => [emptyToNull, ...rules.flat(), checkResult];

const required = (field, label) => body(field).trim().notEmpty().withMessage(`${label} is required`);

const requiredList = (field, label) => body(field).isArray({ min: 1 }).withMessage(`${label} is required`);

const oneOf = (field, values) => body(field).isIn(values).withMessage(`${field} must be one of: ${values.join(', ')}`);

const wholeNumber = (field, label) =>
  body(field).optional({ values: 'falsy' }).isInt({ min: 0 }).withMessage(`${label} must be a whole number`).toInt();

const email = () => body('email').trim().isEmail().withMessage('Please provide a valid email').toLowerCase();

// `when` limits the rule to requests that need a password.
const newPassword = (field, when = () => true) =>
  body(field).if((_value, { req }) => when(req)).custom((value) => {
    const problem = passwordProblem(value);
    if (problem) throw new Error(problem);
    return true;
  });

// Uploads are optional to multer, so a route that needs the file says so here.
const requireFile = (message) => (req, res, next) => {
  if (!req.file) throw badRequest(message);
  next();
};

module.exports = { validate, required, requiredList, oneOf, wholeNumber, email, newPassword, requireFile };
