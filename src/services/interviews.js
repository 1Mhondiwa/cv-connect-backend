const db = require('../config/database');
const notifications = require('./notifications');
const talentRequests = require('./talentRequests');
const { badRequest, conflict, forbidden, notFound } = require('../utils/errors');
const { emitToUsers } = require('./liveEvents');
const logger = require('../utils/logger');

const TYPES = ['video', 'phone', 'in_person'];
const CLOSED = ['completed', 'cancelled'];

// An interview with the user ids of the two people in it
const findInterview = async (interviewId, client = db) => {
  const { rows } = await client.query(
    `SELECT i.*, a.user_id AS associate_user_id, f.user_id AS freelancer_user_id
     FROM interviews i
     JOIN associates a ON a.associate_id = i.associate_id
     JOIN freelancers f ON f.freelancer_id = i.freelancer_id
     WHERE i.interview_id = $1 FOR UPDATE OF i`,
    [interviewId]
  );
  return rows[0];
};

// Only the two people in an interview know that it exists.
const findOwn = async (client, user, interviewId) => {
  const interview = await findInterview(interviewId, client);
  if (![interview?.associate_user_id, interview?.freelancer_user_id].includes(user.user_id)) {
    throw notFound('Interview not found');
  }
  return interview;
};

// Lets an open dashboard show the join button, or close a call, right away.
const pushUpdate = (interview, status) =>
  emitToUsers([interview.associate_user_id, interview.freelancer_user_id], 'interview_updated', {
    interview_id: interview.interview_id,
    status
  });

// The interview is booked even if the notification does not arrive.
const invite = async (interview, request, user, invitation) => {
  const company = user.company_name;
  try {
    await notifications.notify(interview.freelancer_user_id, {
      type: 'interview_scheduled',
      title: 'New interview',
      message: `${company} invited you to a ${interview.interview_type.replace('_', '-')} interview for “${request.title}”.${invitation ? ` “${invitation}”` : ''}`,
      data: {
        interview_id: interview.interview_id,
        interview_type: interview.interview_type,
        scheduled_date: interview.scheduled_date,
        job_title: request.title,
        associate_name: company
      }
    });
  } catch (error) {
    logger.error('Could not send the interview notification:', error);
  }
};

const schedule = async (user, details) => {
  if (new Date(details.scheduled_date) <= new Date()) throw badRequest('Please choose a time in the future');
  const { request_id: requestId, freelancer_id: freelancerId } = details;
  const request = await talentRequests.findOwn(user.associate_id, requestId);
  await talentRequests.checkRecommended(requestId, freelancerId);
  const { rows: [created] } = await db.query(
    `INSERT INTO interviews
       (request_id, associate_id, freelancer_id, interview_type, scheduled_date, location, interview_notes, duration_minutes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (request_id, freelancer_id) WHERE status IN ('scheduled', 'accepted', 'in_progress') DO NOTHING
     RETURNING interview_id`,
    [requestId, user.associate_id, freelancerId, details.interview_type || 'video', details.scheduled_date,
      details.location, details.interview_notes, details.duration_minutes || 60]
  );
  if (!created) throw conflict('An interview with this freelancer is already planned for this request');
  const interview = await findInterview(created.interview_id);
  await invite(interview, request, user, details.invitation_message);
  await pushUpdate(interview, interview.status);
  return interview;
};

const listForUser = async (user, status, page) => {
  const { rows } = await db.query(
    `SELECT i.*, r.title AS request_title, r.description AS request_description,
            f.first_name AS freelancer_first_name, f.last_name AS freelancer_last_name,
            f.headline AS freelancer_headline, f.profile_picture_url AS freelancer_photo,
            a.company_name AS associate_company, a.contact_person AS associate_contact,
            (SELECT COALESCE(json_agg(fb ORDER BY fb.submitted_at DESC), '[]')
             FROM interview_feedback fb WHERE fb.interview_id = i.interview_id) AS feedback
     FROM interviews i
     JOIN talent_requests r ON r.request_id = i.request_id
     JOIN freelancers f ON f.freelancer_id = i.freelancer_id
     JOIN associates a ON a.associate_id = i.associate_id
     WHERE $1 IN (a.user_id, f.user_id) AND ($2::text IS NULL OR i.status = $2)
     ORDER BY i.scheduled_date DESC LIMIT $3 OFFSET $4`,
    [user.user_id, status, page.limit, page.offset]
  );
  return rows;
};

const setStatus = async (interviewId, status, client) => {
  await client.query('UPDATE interviews SET status = $1 WHERE interview_id = $2', [status, interviewId]);
};

const respond = async (user, interviewId, response) => {
  const status = response === 'accepted' ? 'accepted' : 'cancelled';
  const interview = await db.transaction(async (client) => {
    const found = await findOwn(client, user, interviewId);
    if (found.status !== 'scheduled') throw conflict('This invitation has already been answered');
    await setStatus(interviewId, status, client);
    return found;
  });
  await pushUpdate(interview, status);
};

const changeStatus = async (user, interviewId, status) => {
  const interview = await db.transaction(async (client) => {
    const found = await findOwn(client, user, interviewId);
    if (user.user_type === 'freelancer' && status !== 'cancelled') {
      throw forbidden('Only the company can start or finish an interview');
    }
    if (CLOSED.includes(found.status)) throw conflict('This interview is already closed');
    await setStatus(interviewId, status, client);
    return found;
  });
  await pushUpdate(interview, status);
};

const addFeedback = async (user, interviewId, feedback) => {
  const interview = await findOwn(db, user, interviewId);
  if (interview.status !== 'completed') throw badRequest('Feedback is possible once the interview is completed');
  const { rows } = await db.query(
    `INSERT INTO interview_feedback
       (interview_id, evaluator_id, evaluator_type, technical_skills_rating, communication_rating, cultural_fit_rating,
        overall_rating, strengths, areas_for_improvement, detailed_feedback, recommendation)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT ON CONSTRAINT interview_feedback_once DO NOTHING RETURNING feedback_id`,
    [interviewId, user.user_id, user.user_type, feedback.technical_skills_rating, feedback.communication_rating,
      feedback.cultural_fit_rating, feedback.overall_rating, feedback.strengths, feedback.areas_for_improvement,
      feedback.detailed_feedback, feedback.recommendation]
  );
  if (rows.length === 0) throw conflict('You have already sent feedback for this interview');
  return rows[0].feedback_id;
};

const average = (numbers) =>
  numbers.length === 0 ? 0 : Math.round((numbers.reduce((sum, number) => sum + number, 0) / numbers.length) * 10) / 10;

// A freelancer's finished interviews, with what each company said
const listFeedbackFor = async (freelancerId) => {
  const { rows: interviews } = await db.query(
    `SELECT i.interview_id, i.interview_type, i.scheduled_date, i.status,
            r.title AS request_title, a.company_name, a.contact_person AS associate_name, a.industry,
            fb.feedback_id, fb.technical_skills_rating, fb.communication_rating, fb.cultural_fit_rating,
            fb.overall_rating, fb.strengths, fb.areas_for_improvement, fb.detailed_feedback,
            fb.recommendation, fb.submitted_at AS feedback_date
     FROM interviews i
     JOIN associates a ON a.associate_id = i.associate_id
     JOIN talent_requests r ON r.request_id = i.request_id
     LEFT JOIN interview_feedback fb ON fb.interview_id = i.interview_id AND fb.evaluator_type = 'associate'
     WHERE i.freelancer_id = $1 AND i.status = 'completed'
     ORDER BY i.scheduled_date DESC`,
    [freelancerId]
  );
  const received = interviews.filter((interview) => interview.feedback_id);
  const count = (answer) => received.filter((interview) => interview.recommendation === answer).length;
  return {
    interviews,
    summary: {
      totalInterviews: interviews.length,
      feedbackReceived: received.length,
      averageRating: average(received.map((interview) => interview.overall_rating)),
      hireRecommendations: count('hire'),
      maybeRecommendations: count('maybe'),
      noHireRecommendations: count('no_hire')
    }
  };
};

module.exports = {
  TYPES, CLOSED, findInterview, schedule, listForUser, respond, changeStatus, addFeedback, listFeedbackFor
};
