// Uploaded files. CVs and contracts only open with a signed link.
const path = require('path');
const { Router } = require('express');
const { readFile } = require('../services/files');
const { forbidden, notFound } = require('../utils/errors');
const { PRIVATE_FOLDERS, isValidLink } = require('../utils/fileLinks');

const router = Router();

const send = async (folder, req, res) => {
  const { filename } = req.params;
  const content = await readFile(folder, filename);
  if (!content) throw notFound('File not found');
  res.type(path.extname(filename) || 'application/octet-stream').send(content);
};

// A new picture always gets a new name, so an old one can be kept for a day.
router.get('/uploads/profile_images/:filename', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  await send('profile_images', req, res);
});

const sendPrivate = (folder) => async (req, res) => {
  if (!isValidLink(folder, req.params.filename, req.query)) {
    throw forbidden('This file link is invalid or has expired. Refresh the page and open it again.');
  }
  res.set('Cache-Control', 'private, no-store');
  await send(folder, req, res);
};

PRIVATE_FOLDERS.forEach((folder) => router.get(`/uploads/${folder}/:filename`, sendPrivate(folder)));
router.get('/cv/:filename', sendPrivate('cvs'));

module.exports = router;
