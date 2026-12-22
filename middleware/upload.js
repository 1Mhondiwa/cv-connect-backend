// middleware/upload.js
const multer = require('multer');
const path = require('path');
const { databaseStorage } = require('../utils/fileStore');

const MEGABYTE = 1024 * 1024;

const startsWith = (buffer, bytes) => buffer.subarray(0, bytes.length).equals(Buffer.from(bytes));

// The name of a file proves nothing, so the first bytes are checked too.
const SIGNATURES = {
  '.pdf': (buffer) => buffer.subarray(0, 1024).includes('%PDF-'),
  '.docx': (buffer) => startsWith(buffer, [0x50, 0x4b]),
  '.doc': (buffer) => startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0]),
  '.txt': (buffer) => !buffer.includes(0),
  '.png': (buffer) => startsWith(buffer, [0x89, 0x50, 0x4e, 0x47]),
  '.jpg': (buffer) => startsWith(buffer, [0xff, 0xd8, 0xff]),
  '.jpeg': (buffer) => startsWith(buffer, [0xff, 0xd8, 0xff])
};

const createUpload = ({ folder, prefix, extensions, message, maxSize }) => {
  const refuse = () => Object.assign(new Error(message), { status: 400 });
  return multer({
    storage: databaseStorage(folder, prefix, (file, buffer) => {
      if (!SIGNATURES[path.extname(file.originalname).toLowerCase()](buffer)) throw refuse();
    }),
    fileFilter: (req, file, done) => {
      if (extensions.includes(path.extname(file.originalname).toLowerCase())) done(null, true);
      else done(refuse());
    },
    limits: { fileSize: maxSize, files: 1 }
  });
};

const uploadCV = createUpload({
  folder: 'cvs',
  prefix: 'cv',
  extensions: ['.pdf', '.docx', '.doc', '.txt'],
  message: 'Invalid file type. Only PDF, DOCX, DOC, and TXT files are allowed.',
  maxSize: Number(process.env.MAX_FILE_SIZE) || 5 * MEGABYTE
});

const uploadProfileImage = createUpload({
  folder: 'profile_images',
  prefix: 'profile',
  extensions: ['.jpg', '.jpeg', '.png'],
  message: 'Invalid file type. Only JPG, JPEG, and PNG files are allowed.',
  maxSize: 2 * MEGABYTE
});

const uploadContract = createUpload({
  folder: 'contracts',
  prefix: 'contract',
  extensions: ['.pdf'],
  message: 'Only PDF files are allowed',
  maxSize: 10 * MEGABYTE
});

const uploadSignedContract = createUpload({
  folder: 'signed_contracts',
  prefix: 'signed-contract',
  extensions: ['.pdf'],
  message: 'Invalid file type. Only PDF files are allowed for signed contracts.',
  maxSize: 10 * MEGABYTE
});

module.exports = {
  uploadCV,
  uploadProfileImage,
  uploadContract,
  uploadSignedContract
};
