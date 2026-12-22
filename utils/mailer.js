// utils/mailer.js
// Sends email through Resend's web API. Free hosts block the usual SMTP ports,
// so this needs only HTTPS. Without a key, emails are skipped and logged.
const logger = require('./logger');

const isConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const sendEmail = async ({ to, subject, text }) => {
  if (!isConfigured()) {
    logger.warn(`Email is not set up, so "${subject}" was not sent`);
    return false;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
    return true;
  } catch (error) {
    logger.error(`Could not send "${subject}":`, error);
    return false;
  }
};

module.exports = { sendEmail };
