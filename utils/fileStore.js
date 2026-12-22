// utils/fileStore.js
// Uploaded files live in the database, next to the records that point at them.
const crypto = require('crypto');
const path = require('path');
const db = require('../config/database');
const logger = require('./logger');

const saveFile = async (folder, filename, content) => {
  await db.query('INSERT INTO "Stored_File" (folder, filename, content) VALUES ($1, $2, $3)', [folder, filename, content]);
};

const readFile = async (folder, filename) => {
  const result = await db.query('SELECT content FROM "Stored_File" WHERE folder = $1 AND filename = $2', [folder, filename]);
  return result.rows[0]?.content;
};

// A leftover file harms nobody, so a failed clean-up never fails the request.
const removeFile = async (folder, filename) => {
  if (!filename) return;
  try {
    await db.query('DELETE FROM "Stored_File" WHERE folder = $1 AND filename = $2', [folder, path.basename(filename)]);
  } catch (error) {
    logger.error('Could not remove a stored file:', error);
  }
};

const removeUpload = (file) => (file ? removeFile(file.folder, file.filename) : undefined);

// Multer storage engine: reads the upload into memory and saves it as one row.
const databaseStorage = (folder, prefix, check) => ({
  _handleFile: (req, file, done) => {
    const chunks = [];
    file.stream.on('data', (chunk) => chunks.push(chunk));
    file.stream.on('error', done);
    file.stream.on('end', () => {
      // Too big: multer cut the stream and refuses the request itself.
      if (file.stream.truncated) {
        done(null, {});
        return;
      }
      const buffer = Buffer.concat(chunks);
      try {
        check(file, buffer);
      } catch (error) {
        done(error);
        return;
      }
      const filename = `${prefix}-${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
      saveFile(folder, filename, buffer)
        .then(() => done(null, { folder, filename, buffer, size: buffer.length }))
        .catch(done);
    });
  },
  _removeFile: (req, file, done) => {
    removeFile(folder, file.filename).then(() => done(null), done);
  }
});

module.exports = { databaseStorage, readFile, removeFile, removeUpload };
