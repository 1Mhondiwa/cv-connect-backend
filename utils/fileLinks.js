// utils/fileLinks.js
// CVs and contracts are personal documents, so they are never served from a
// plain URL. Endpoints that have already checked who is asking hand out a
// signed link that stops working after a while. Links are used instead of an
// Authorization header because browsers and phones open them directly.
const crypto = require('crypto');
const path = require('path');
const { readFile } = require('./fileStore');

const LINK_LIFETIME_SECONDS = 2 * 60 * 60;
const PRIVATE_FOLDERS = ['cvs', 'contracts', 'signed_contracts'];

const signatureFor = (folder, filename, expires) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET environment variable is not set');
  return crypto
    .createHmac('sha256', secret)
    .update(`file-link:${folder}/${filename}:${expires}`)
    .digest('hex');
};

const signedName = (folder, filename) => {
  const expires = Math.floor(Date.now() / 1000) + LINK_LIFETIME_SECONDS;
  const signature = signatureFor(folder, filename, expires);
  return `${encodeURIComponent(filename)}?expires=${expires}&signature=${signature}`;
};

// '/uploads/contracts/a.pdf' -> '/uploads/contracts/a.pdf?expires=…&signature=…'
const signUploadPath = (uploadPath) => {
  const match = /^\/uploads\/([^/]+)\/([^/?]+)$/.exec(uploadPath || '');
  if (!match || !PRIVATE_FOLDERS.includes(match[1])) return uploadPath;
  return `/uploads/${match[1]}/${signedName(match[1], match[2])}`;
};

// Clients build a CV link as `/cv/${stored_filename}`, so the signature travels
// with the filename and existing web and mobile versions keep working.
const signCvFilename = (filename) => (filename ? signedName('cvs', filename) : filename);

const withSignedCv = (cv) =>
  cv ? { ...cv, stored_filename: signCvFilename(cv.stored_filename) } : cv;

const withSignedContracts = (hire) => ({
  ...hire,
  contract_pdf_path: signUploadPath(hire.contract_pdf_path),
  signed_contract_pdf_path: signUploadPath(hire.signed_contract_pdf_path)
});

const isValidLink = (folder, filename, { expires, signature }) => {
  if (typeof expires !== 'string' || typeof signature !== 'string') return false;
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now() / 1000) return false;
  const expected = Buffer.from(signatureFor(folder, filename, expires));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

const sendStoredFile = async (folder, req, res, next) => {
  try {
    const { filename } = req.params;
    const content = await readFile(folder, filename);
    if (!content) return res.status(404).json({ success: false, message: 'File not found' });
    return res.type(path.extname(filename) || 'application/octet-stream').send(content);
  } catch (error) {
    return next(error);
  }
};

// Serves one private folder, only for a valid link.
const servePrivateFile = (folder) => (req, res, next) => {
  if (!isValidLink(folder, req.params.filename, req.query)) {
    return res.status(403).json({
      success: false,
      message: 'This file link is invalid or has expired. Refresh the page and open it again.'
    });
  }
  res.set('Cache-Control', 'private, no-store');
  return sendStoredFile(folder, req, res, next);
};

// Profile pictures are public, and a new picture always gets a new name.
const serveProfileImage = (req, res, next) => {
  res.set('Cache-Control', 'public, max-age=86400');
  return sendStoredFile('profile_images', req, res, next);
};

module.exports = {
  LINK_LIFETIME_SECONDS,
  PRIVATE_FOLDERS,
  servePrivateFile,
  serveProfileImage,
  signCvFilename,
  signUploadPath,
  withSignedContracts,
  withSignedCv
};
