const db = require('../config/database');
const { removeFile } = require('./files');

// Where each role keeps its picture
const TABLES = { freelancer: 'freelancers', associate: 'associates', admin: 'users', ecs_employee: 'users' };

const setPicture = async (user, url) => {
  await db.query(`UPDATE ${TABLES[user.user_type]} SET profile_picture_url = $1 WHERE user_id = $2`, [url, user.user_id]);
  await removeFile('profile_images', user.profile_picture_url);
};

const replacePicture = async (user, filename) => {
  const url = `/uploads/profile_images/${filename}`;
  await setPicture(user, url);
  return url;
};

const removePicture = (user) => setPicture(user, null);

module.exports = { replacePicture, removePicture };
