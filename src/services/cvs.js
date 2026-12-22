// A freelancer's CV: the file, and the jobs and education that were read from it
const crypto = require('crypto');
const db = require('../config/database');
const { readCv } = require('./cvReader');
const { removeFile } = require('./files');
const skills = require('./skills');
const { badRequest, notFound } = require('../utils/errors');
const logger = require('../utils/logger');

const withIds = (entries) => entries.map((entry) => ({ id: crypto.randomUUID(), ...entry }));

// A CV nobody can read is still worth keeping, so this never fails an upload.
const readUpload = async (file) => {
  try {
    const data = await readCv(file.buffer, file.filename);
    return { ...data, work_experience: withIds(data.work_experience), education: withIds(data.education) };
  } catch (error) {
    logger.warn(`Could not read a CV: ${error.message}`);
    return null;
  }
};

// What a visitor sees before signing up. Nothing is saved, and contact details
// are left out because nobody needs them on the screen.
const preview = async (file) => {
  const data = await readCv(file.buffer, file.originalname).catch((error) => {
    logger.warn(`Could not read a CV: ${error.message}`);
    throw badRequest('We could not read this file. Please try a PDF or Word document with text in it.');
  });
  const { first_name, last_name, headline, years_experience, skills: found, work_experience, education } = data;
  return { first_name, last_name, headline, years_experience, skills: found, work_experience, education };
};

// What the CV does not mention stays as it was.
const fillProfile = (client, freelancerId, data) =>
  client.query(
    `UPDATE freelancers
     SET first_name = COALESCE($1, first_name), last_name = COALESCE($2, last_name), phone = COALESCE($3, phone),
         address = COALESCE($4, address), headline = COALESCE($5, headline), summary = COALESCE($6, summary),
         linkedin_url = COALESCE($7, linkedin_url), github_url = COALESCE($8, github_url),
         years_experience = COALESCE($9, years_experience)
     WHERE freelancer_id = $10`,
    [data.first_name, data.last_name, data.phone, data.address, data.headline, data.summary,
      data.linkedin_url, data.github_url, data.years_experience, freelancerId]
  );

// Replaces the old CV, and fills in the profile from the new one.
const saveUpload = async (freelancerId, file) => {
  const data = await readUpload(file);
  const { cv, oldFilename } = await db.transaction(async (client) => {
    const { rows: [old] } = await client.query('DELETE FROM cvs WHERE freelancer_id = $1 RETURNING stored_filename', [freelancerId]);
    const { rows: [saved] } = await client.query(
      `INSERT INTO cvs (freelancer_id, original_filename, stored_filename, file_size, parsed_data, parsing_status)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING cv_id, parsed_data, parsing_status`,
      [freelancerId, file.originalname, file.filename, file.size, JSON.stringify(data || {}), data ? 'completed' : 'failed']
    );
    if (data) {
      await fillProfile(client, freelancerId, data);
      if (data.skills.length > 0) await skills.replaceAll(client, freelancerId, data.skills);
    }
    return { cv: saved, oldFilename: old?.stored_filename };
  });
  await removeFile('cvs', oldFilename);
  return cv;
};

// The two lists people can edit on their profile. `list` is its name in the CV.
const changeEntries = (freelancerId, list, change) =>
  db.transaction(async (client) => {
    const { rows: [cv] } = await client.query(
      'SELECT cv_id, parsed_data FROM cvs WHERE freelancer_id = $1 FOR UPDATE',
      [freelancerId]
    );
    if (!cv) throw notFound('No CV found. Please upload a CV first.');
    const { entries, result } = change(cv.parsed_data[list] || []);
    await client.query('UPDATE cvs SET parsed_data = jsonb_set(parsed_data, ARRAY[$1], $2) WHERE cv_id = $3', [
      list, JSON.stringify(entries), cv.cv_id
    ]);
    return result;
  });

const indexOf = (entries, id) => {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) throw notFound('This entry does not exist any more');
  return index;
};

const addEntry = (freelancerId, list, values) =>
  changeEntries(freelancerId, list, (entries) => {
    const entry = { id: crypto.randomUUID(), ...values };
    return { entries: [...entries, entry], result: entry };
  });

const updateEntry = (freelancerId, list, id, values) =>
  changeEntries(freelancerId, list, (entries) => {
    const entry = { id, ...values };
    return { entries: entries.with(indexOf(entries, id), entry), result: entry };
  });

const removeEntry = (freelancerId, list, id) =>
  changeEntries(freelancerId, list, (entries) => ({ entries: entries.toSpliced(indexOf(entries, id), 1) }));

module.exports = { preview, saveUpload, addEntry, updateEntry, removeEntry };
