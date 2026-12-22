const db = require('../../src/config/database');
const {
  as, askForTalent, createAdmin, createCompany, createFreelancer, planInterview, recommend, startApi, tomorrow
} = require('../helpers/api');

startApi();

let admin;
let company;
let freelancer;
let outsider;
let requestId;
beforeAll(async () => {
  [admin, company, outsider] = [await createAdmin(), await createCompany(), await createFreelancer()];
});
beforeEach(async () => {
  freelancer = await createFreelancer();
  requestId = await askForTalent(company);
  await recommend(admin, requestId, freelancer).expect(200);
});

const invite = (details = {}) =>
  as(company).post('/interview/schedule').send({
    request_id: requestId, freelancer_id: freelancer.freelancer_id, interview_type: 'video', scheduled_date: tomorrow(), ...details
  });
const answer = (person, id, response) => as(person).post('/interview/respond').send({ interview_id: id, response });
const setStatus = (person, id, status) => as(person).put('/interview/status').send({ interview_id: id, status });
const giveFeedback = (person, id, details = {}) =>
  as(person).post('/interview/feedback').send({ interview_id: id, overall_rating: 5, recommendation: 'hire', ...details });

const planDone = async () => {
  const id = await planInterview(company, requestId, freelancer);
  await answer(freelancer, id, 'accepted').expect(200);
  await setStatus(company, id, 'completed').expect(200);
  return id;
};

describe('inviting', () => {
  it('tells the freelancer and shows the interview to both', async () => {
    const id = await planInterview(company, requestId, freelancer, { invitation_message: 'Looking forward to it' });
    for (const person of [company, freelancer]) {
      const { interviews } = (await as(person).get('/interview?status=scheduled').expect(200)).body;
      expect(interviews).toContainEqual(expect.objectContaining({ interview_id: id, request_title: 'React developer', feedback: [] }));
    }
    const { data: [notification] } = (await as(freelancer).get('/interview/notifications').expect(200)).body;
    expect(notification).toMatchObject({ notification_type: 'interview_scheduled', is_read: false, data: { interview_id: id } });
    expect(notification.message).toContain('Looking forward to it');

    const path = `/interview/notifications/${notification.notification_id}/read`;
    await as(outsider).put(path).expect(404);
    await as(freelancer).put(path).expect(200);
    expect((await as(freelancer).get('/interview/notifications')).body.data[0].is_read).toBe(true);
  });

  it.each([
    ['a time in the past', { scheduled_date: '2020-01-01T10:00:00Z' }, 400],
    ['a date that is not one', { scheduled_date: 'soon' }, 400],
    ['a type we do not offer', { interview_type: 'telepathy' }, 400],
    ['a missing freelancer', { freelancer_id: '' }, 400],
    ['an unknown request', { request_id: 99999 }, 404]
  ])('refuses %s', async (_name, details, status) => {
    await invite(details).expect(status);
  });

  it('refuses someone who was not recommended', async () => {
    await invite({ freelancer_id: outsider.freelancer_id }).expect(400);
  });

  it('allows one open interview per request, and a new one after it is cancelled', async () => {
    const id = await planInterview(company, requestId, freelancer);
    await invite().expect(409);
    await answer(freelancer, id, 'declined').expect(200);
    await invite().expect(201);
  });
});

describe('answering and changing', () => {
  it('takes one answer', async () => {
    const id = await planInterview(company, requestId, freelancer);
    await answer(freelancer, id, 'perhaps').expect(400);
    await answer(freelancer, id, 'accepted').expect(200);
    await answer(freelancer, id, 'declined').expect(409);
  });

  it('lets the freelancer cancel, but not start or finish', async () => {
    const id = await planInterview(company, requestId, freelancer);
    await setStatus(freelancer, id, 'completed').expect(403);
    await setStatus(freelancer, id, 'cancelled').expect(200);
    await setStatus(company, id, 'in_progress').expect(409);
  });

  it('looks as if it did not exist to everyone else', async () => {
    const id = await planDone();
    await answer(outsider, id, 'accepted').expect(404);
    await setStatus(outsider, id, 'cancelled').expect(404);
    await giveFeedback(outsider, id).expect(404);
    expect((await as(outsider).get('/interview').expect(200)).body.interviews).toEqual([]);
  });
});

describe('feedback', () => {
  it('waits until the interview is completed', async () => {
    await giveFeedback(company, await planInterview(company, requestId, freelancer)).expect(400);
  });

  it('is given once by each side, and the freelancer sees what the company said', async () => {
    const id = await planDone();
    await giveFeedback(company, id, { overall_rating: 4, technical_skills_rating: 5, strengths: 'Clear' }).expect(201);
    await giveFeedback(company, id).expect(409);
    await giveFeedback(freelancer, id, { overall_rating: 3, recommendation: 'maybe' }).expect(201);
    const { data } = (await as(freelancer).get('/interview/my-feedback').expect(200)).body;
    expect(data.interviews).toEqual([expect.objectContaining({ interview_id: id, overall_rating: 4, strengths: 'Clear' })]);
    expect(data.summary).toEqual({
      totalInterviews: 1, feedbackReceived: 1, averageRating: 4, hireRecommendations: 1, maybeRecommendations: 0, noHireRecommendations: 0
    });
  });

  it.each([
    ['a rating above 5', { overall_rating: 6 }],
    ['no overall rating', { overall_rating: null }],
    ['an unknown recommendation', { recommendation: 'perhaps' }]
  ])('refuses %s', async (_name, details) => {
    await giveFeedback(company, await planDone(), details).expect(400);
  });
});

it('still books the interview when the notification cannot be saved', async () => {
  await db.query('ALTER TABLE notifications RENAME TO notifications_away');
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  await invite().expect(201);
  expect(log).toHaveBeenCalledTimes(1);
  log.mockRestore();
  await db.query('ALTER TABLE notifications_away RENAME TO notifications');
});
