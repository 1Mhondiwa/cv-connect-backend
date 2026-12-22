// What every role can do with its own account
const activities = require('../services/activities');
const pictures = require('../services/pictures');

const listActivity = async (req, res) => {
  res.json({ success: true, activities: await activities.listRecent(req.user.user_id) });
};

const uploadPicture = async (req, res) => {
  const url = await pictures.replacePicture(req.user, req.file.filename);
  res.json({ success: true, message: 'Profile image uploaded successfully', image_url: url });
};

const removePicture = async (req, res) => {
  await pictures.removePicture(req.user);
  res.json({ success: true, message: 'Profile image deleted successfully' });
};

module.exports = { listActivity, uploadPicture, removePicture };
