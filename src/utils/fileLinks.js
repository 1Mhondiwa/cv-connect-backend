// CVs and contracts are personal documents, so they never have a plain address.
// Endpoints that already checked who is asking hand out a signed link that
// stops working after a while. A link is used instead of an Authorization
// header because browsers and phones open it directly.
const crypto = require('crypto');

const LINK_LIFETIME_SECONDS = 2 * 60 * 60;
const PRIVATE_FOLDERS = ['cvs', 'contracts', 'signed_contracts'];

const signatureFor = (folder, filename, expires) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`file-link:${folder}/${filename}:${expires}`).digest('hex');

const signedName = (folder, filename) => {
  const expires = Math.floor(Date.now() / 1000) + LINK_LIFETIME_SECONDS;
  return `${encodeURIComponent(filename)}?expires=${expires}&signature=${signatureFor(folder, filename, expires)}`;
};

// '/uploads/contracts/a.pdf' -> '/uploads/contracts/a.pdf?expires=…&signature=…'
const signUploadPath = (uploadPath) => {
  const [, folder, filename] = /^\/uploads\/([^/]+)\/([^/?]+)$/.exec(uploadPath || '') || [];
  return PRIVATE_FOLDERS.includes(folder) ? `/uploads/${folder}/${signedName(folder, filename)}` : uploadPath;
};

// The apps open a CV at `/cv/${stored_filename}`, so its signature travels
// with the file name.
const withSignedCv = (cv) => cv && { ...cv, stored_filename: signedName('cvs', cv.stored_filename) };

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

module.exports = { LINK_LIFETIME_SECONDS, PRIVATE_FOLDERS, isValidLink, signUploadPath, withSignedContracts, withSignedCv };
