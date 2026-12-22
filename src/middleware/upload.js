const path = require('path');
const multer = require('multer');
const { databaseStorage } = require('../services/files');
const { badRequest } = require('../utils/errors');

const MEGABYTE = 1024 * 1024;

const startsWith = (...bytes) => (buffer) => buffer.subarray(0, bytes.length).equals(Buffer.from(bytes));

// The name of a file proves nothing, so its first bytes are checked too.
const SIGNATURES = {
  '.pdf': (buffer) => buffer.subarray(0, 1024).includes('%PDF-'),
  '.docx': startsWith(0x50, 0x4b),
  '.doc': startsWith(0xd0, 0xcf, 0x11, 0xe0),
  '.txt': (buffer) => !buffer.includes(0),
  '.png': startsWith(0x89, 0x50, 0x4e, 0x47),
  '.jpg': startsWith(0xff, 0xd8, 0xff),
  '.jpeg': startsWith(0xff, 0xd8, 0xff)
};

const extensionOf = (file) => path.extname(file.originalname).toLowerCase();

// Middleware that accepts one file in `field` and saves it in `folder`.
const acceptFile = ({ field, folder, extensions, megabytes, message }) =>
  multer({
    storage: databaseStorage(folder, (file, buffer) => {
      if (!SIGNATURES[extensionOf(file)](buffer)) throw badRequest(message);
    }),
    fileFilter: (req, file, done) => {
      if (extensions.includes(extensionOf(file))) done(null, true);
      else done(badRequest(message));
    },
    limits: { fileSize: megabytes * MEGABYTE, files: 1 },
    // Keeps accents in file names
    defParamCharset: 'utf8'
  }).single(field);

const acceptCv = acceptFile({
  field: 'cv',
  folder: 'cvs',
  extensions: ['.pdf', '.docx', '.doc', '.txt'],
  megabytes: 10,
  message: 'Please choose a PDF, DOCX, DOC or TXT file'
});

const acceptPicture = acceptFile({
  field: 'image',
  folder: 'profile_images',
  extensions: ['.jpg', '.jpeg', '.png'],
  megabytes: 2,
  message: 'Please choose a JPG or PNG picture'
});

const acceptContract = acceptFile({
  field: 'contract_pdf',
  folder: 'contracts',
  extensions: ['.pdf'],
  megabytes: 10,
  message: 'The contract must be a PDF file'
});

const acceptSignedContract = acceptFile({
  field: 'signed_contract',
  folder: 'signed_contracts',
  extensions: ['.pdf'],
  megabytes: 10,
  message: 'The signed contract must be a PDF file'
});

module.exports = { acceptCv, acceptPicture, acceptContract, acceptSignedContract };
