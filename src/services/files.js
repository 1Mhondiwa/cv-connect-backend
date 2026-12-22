// Uploaded files live in the database, next to the records that point at them.
const crypto = require('crypto');
const path = require('path');
const db = require('../config/database');
const logger = require('../utils/logger');

const saveFile = async (folder, filename, content) => {
  await db.query('INSERT INTO stored_files (folder, filename, content) VALUES ($1, $2, $3)', [folder, filename, content]);
};

const readFile = async (folder, filename) => {
  const { rows } = await db.query('SELECT content FROM stored_files WHERE folder = $1 AND filename = $2', [folder, filename]);
  return rows[0]?.content;
};

// Accepts a file name or the whole path a record holds. A leftover file harms
// nobody, so a failed clean-up never fails the request.
const removeFile = async (folder, filename) => {
  if (!filename) return;
  try {
    await db.query('DELETE FROM stored_files WHERE folder = $1 AND filename = $2', [folder, path.basename(filename)]);
  } catch (error) {
    logger.error('Could not remove a stored file:', error);
  }
};

const removeUpload = async (file) => removeFile(file?.folder, file?.filename);

// Storage for multer: reads the upload into memory, checks it and saves it
// under a name nobody can guess. Without a folder, the file is never saved.
const databaseStorage = (folder, check) => ({
  _handleFile: async (req, file, done) => {
    try {
      const buffer = Buffer.concat(await file.stream.toArray());
      // Too big: multer cut the file short and refuses the request itself
      if (file.stream.truncated) return done(null, {});
      check(file, buffer);
      if (!folder) return done(null, { buffer, size: buffer.length });
      const filename = crypto.randomUUID() + path.extname(file.originalname).toLowerCase();
      await saveFile(folder, filename, buffer);
      return done(null, { folder, filename, buffer, size: buffer.length });
    } catch (error) {
      return done(error);
    }
  },
  _removeFile: (req, file, done) => removeUpload(file).then(() => done(null), done)
});

module.exports = { databaseStorage, readFile, removeFile, removeUpload };
