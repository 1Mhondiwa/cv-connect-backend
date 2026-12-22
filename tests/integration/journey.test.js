// One hire from start to finish, through the real API and a real database:
// a company applies, asks for talent, interviews someone, and hires them.
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_SECRET ||= 'test-secret';
process.env.JWT_EXPIRES_IN ||= '1h';
process.env.ADMIN_SECRET_KEY = 'admin-key-for-tests';
process.env.ECS_EMPLOYEE_SECRET_KEY = 'employee-key-for-tests';

const http = require('http');
const request = require('supertest');
const { io: connectClient } = require('socket.io-client');
const db = require('../../config/database');
const { app } = require('../../app');
const { migrate } = require('../../scripts/migrate');
const { attachRealtime } = require('../../realtime');
const { seedDemo } = require('../../services/demoData');

const PASSWORD = 'Strong!Pass42';
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const CV_TEXT = `Thandi Nkosi
thandi@example.com
+27 82 000 0000

Skills
JavaScript, React, PostgreSQL

Work Experience
Software Engineer at Example Labs
January 2022 - Present
Built internal tools with React and PostgreSQL.

Education
BSc Computer Science, Example University
2018 - 2021
`;

let server;
let io;
const tokens = {};
const ids = {};

const as = (who) => {
  const call = (method) => (path) => request(server)[method](`/api${path}`).set('Authorization', `Bearer ${tokens[who]}`);
  return { get: call('get'), post: call('post'), put: call('put'), delete: call('delete') };
};
const signIn = async (who, email, password = PASSWORD) => {
  const res = await request(server).post('/api/auth/login').send({ email, password }).expect(200);
  tokens[who] = res.body.token;
  return res.body.user;
};
const download = (path) => request(server).get(path).buffer(true).parse((res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
});

beforeAll(async () => {
  // This test empties the database, so it only ever runs on a local one.
  if (process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(process.env.DB_HOST)) {
    throw new Error('Set DB_HOST to a local database that may be emptied');
  }
  await db.query('DROP SCHEMA public CASCADE');
  await db.query('CREATE SCHEMA public');
  await migrate();
  server = http.createServer(app);
  io = attachRealtime(server);
  await new Promise((resolve) => server.listen(0, resolve));
});

afterAll(async () => {
  await io.close();
  delete global.io;
  await db.pool.end();
});

describe('accounts', () => {
  it('creates staff only with the right key and a strong password', async () => {
    const create = (path, body) => request(server).post(`/api/auth/${path}`).send(body);
    const admin = { email: 'admin@example.com', password: PASSWORD };
    await create('create-admin', admin).expect(403);
    await create('create-admin', { ...admin, secretKey: 'wrong' }).expect(403);
    await create('create-admin', { ...admin, password: 'weak', secretKey: 'admin-key-for-tests' }).expect(400);
    await create('create-admin', { ...admin, secretKey: 'admin-key-for-tests' }).expect(201);
    await create('create-ecs-employee', {
      email: 'staff@example.com', password: PASSWORD, first_name: 'Sam', last_name: 'Dube', secretKey: 'employee-key-for-tests'
    }).expect(201);
    await signIn('admin', 'admin@example.com');
    await signIn('staff', 'staff@example.com');
  });

  it('registers a freelancer, whatever the case of the email', async () => {
    const person = { email: 'Thandi@Example.com', password: PASSWORD, first_name: 'Thandi', last_name: 'Nkosi', phone: '0820000000' };
    await request(server).post('/api/auth/register').send(person).expect(201);
    await request(server).post('/api/auth/register').send({ ...person, email: 'thandi@example.com' }).expect(409);
    ids.freelancerUser = (await signIn('freelancer', 'THANDI@example.com')).user_id;
  });

  it('never returns the password hash', async () => {
    const res = await as('freelancer').get('/auth/verify').expect(200);
    expect(res.body.user.email).toBe('thandi@example.com');
    expect(JSON.stringify(res.body)).not.toMatch(/hashed_password|verification_token/);
  });

  it('resets a password once, and stores only a hash of the token', async () => {
    const asked = await request(server).post('/api/auth/request-reset').send({ email: 'thandi@example.com' }).expect(200);
    const token = asked.body.debug.reset_token;
    expect((await db.query('SELECT 1 FROM "User" WHERE verification_token = $1', [token])).rowCount).toBe(0);
    const reset = () => request(server).post('/api/auth/reset-password').send({ token, password: 'Another!Pass43' });
    await reset().expect(200);
    await reset().expect(400);
    await signIn('freelancer', 'thandi@example.com', 'Another!Pass43');
  });

  it('turns an approved company request into an account', async () => {
    const applied = await request(server).post('/api/associate-request/submit').send({
      email: 'hr@acme.example', company_name: 'Acme', industry: 'Software', contact_person: 'Lee Adams', phone: '0110000000'
    }).expect(201);
    const review = `/associate-request/requests/${applied.body.data.request_id}/review`;
    await as('freelancer').put(review).send({ status: 'approved', password: PASSWORD }).expect(403);
    expect((await as('staff').get('/associate-request/requests').expect(200)).body.requests).toHaveLength(1);
    await as('staff').put(review).send({ status: 'approved', password: 'weak' }).expect(400);
    await as('staff').put(review).send({ status: 'approved', password: PASSWORD, review_notes: 'Checked' }).expect(200);
    await as('staff').put(review).send({ status: 'rejected' }).expect(409);

    const user = await signIn('associate', 'hr@acme.example');
    expect(user.has_changed_temp_password).toBe(false);
    ids.associateUser = user.user_id;
    await as('associate').post('/associate/change-password').send({ oldPassword: PASSWORD, newPassword: 'Changed!Pass44' }).expect(200);
    expect((await signIn('associate', 'hr@acme.example', 'Changed!Pass44')).has_changed_temp_password).toBe(true);
  });
});

describe('profile and CV', () => {
  it('reads a CV, fills in the profile and keeps the file private', async () => {
    await as('freelancer').post('/freelancer/cv/upload').attach('cv', Buffer.from(CV_TEXT), 'Thandi CV.txt').expect(200);
    const { profile } = (await as('freelancer').get('/freelancer/profile').expect(200)).body;
    ids.freelancer = profile.freelancer_id;
    expect(profile.skills.map((skill) => skill.skill_name || skill.name)).toEqual(expect.arrayContaining(['React']));
    const file = await download(`/cv/${profile.cv.stored_filename}`).expect(200);
    expect(file.body.toString()).toBe(CV_TEXT);
    await request(server).get(`/cv/${profile.cv.stored_filename.split('?')[0]}`).expect(403);
  });

  it('replaces the old CV file instead of keeping both', async () => {
    await as('freelancer').post('/freelancer/cv/upload').attach('cv', Buffer.from(CV_TEXT), 'New CV.txt').expect(200);
    expect((await db.query(`SELECT 1 FROM "Stored_File" WHERE folder = 'cvs'`)).rowCount).toBe(1);
  });

  it('refuses files that are not what their name says', async () => {
    await as('freelancer').post('/freelancer/cv/upload').attach('cv', Buffer.from('<html>'), 'cv.pdf').expect(400);
    await as('freelancer').post('/freelancer/profile-image').attach('image', Buffer.from('<svg>'), 'me.png').expect(400);
  });

  it('serves and removes a profile picture', async () => {
    const { image_url: url } = (await as('freelancer').post('/freelancer/profile-image').attach('image', PNG, 'me.png').expect(200)).body;
    const image = await download(url).expect(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.body.equals(PNG)).toBe(true);
    await as('freelancer').delete('/freelancer/profile-image').expect(200);
    await request(server).get(url).expect(404);
  });

  it('changes availability', async () => {
    await as('freelancer').put('/freelancer/availability').send({ availability_status: 'available' }).expect(200);
  });
});

describe('from request to contract', () => {
  it('sends a request to staff, who recommend a freelancer', async () => {
    await as('admin').put(`/admin/freelancers/${ids.freelancer}/approve`).expect(200);
    await as('associate').post('/associate/freelancer-request').send({
      title: 'React developer', description: 'Build our portal', required_skills: ['React'], min_experience: 1, urgency_level: 'high'
    }).expect(201);
    const { requests } = (await as('staff').get('/admin/associate-requests').expect(200)).body;
    ids.request = requests[0].request_id;
    await as('staff').post(`/admin/associate-requests/${ids.request}/recommendations`).send({
      freelancer_ids: [ids.freelancer], admin_notes: 'Strong match', highlighted_freelancers: [ids.freelancer]
    }).expect(200);

    const path = `/associate/freelancer-requests/${ids.request}`;
    const { recommendations } = (await as('associate').get(`${path}/recommendations`).expect(200)).body;
    expect(recommendations).toHaveLength(1);
    for (const response of ['interested', 'interested']) {
      await as('associate').post(`${path}/respond`).send({ freelancer_id: ids.freelancer, response, notes: 'Good' }).expect(200);
    }
    const mine = (await as('associate').get('/associate/freelancer-requests').expect(200)).body.requests[0];
    expect(Number(mine.response_count)).toBe(1);
  });

  it('messages both ways, live', async () => {
    const created = await as('associate').post('/message/conversations').send({ freelancer_id: ids.freelancer }).expect(201);
    ids.conversation = created.body.conversation.conversation_id;
    const socket = connectClient(`http://localhost:${server.address().port}`, { auth: { token: tokens.freelancer }, transports: ['websocket'] });
    await new Promise((resolve) => socket.once('connect', resolve));
    const arrived = new Promise((resolve) => socket.once('receive_message', resolve));
    const path = `/message/conversations/${ids.conversation}`;
    await as('associate').post(`${path}/messages`).send({ content: 'Hello Thandi' }).expect(201);
    expect((await arrived).content).toBe('Hello Thandi');
    socket.disconnect();

    expect(Number((await as('freelancer').get('/message/unread-count').expect(200)).body.total_unread)).toBe(1);
    await as('freelancer').put(`${path}/read`).expect(200);
    expect(Number((await as('freelancer').get('/message/unread-count')).body.total_unread)).toBe(0);
    await as('staff').get(`${path}/messages`).expect(403);
  });

  it('shows the newest messages first when there are many', async () => {
    const path = `/message/conversations/${ids.conversation}/messages`;
    for (let i = 1; i <= 21; i += 1) await as('freelancer').post(path).send({ content: `Reply ${i}` }).expect(201);
    const { messages } = (await as('associate').get(path).expect(200)).body;
    expect(messages).toHaveLength(20);
    expect(messages.at(-1).content).toBe('Reply 21');
  });

  it('schedules, accepts, holds and reviews an interview', async () => {
    const scheduled = await as('associate').post('/interview/schedule').send({
      request_id: ids.request, freelancer_id: ids.freelancer, interview_type: 'video', duration_minutes: 45,
      scheduled_date: new Date(Date.now() + 86400000).toISOString(), interview_notes: 'Bring examples', invitation_message: 'Looking forward to it'
    }).expect(201);
    const interview_id = scheduled.body.data.interview_id;
    const notifications = (await as('freelancer').get('/interview/notifications').expect(200)).body;
    expect(JSON.stringify(notifications)).toContain('Looking forward to it');

    const status = (who, value) => as(who).put('/interview/status').send({ interview_id, status: value });
    await as('freelancer').post('/interview/respond').send({ interview_id, response: 'accepted' }).expect(200);
    await status('freelancer', 'completed').expect(403);
    await status('associate', 'in_progress').expect(200);
    await status('associate', 'completed').expect(200);
    await status('associate', 'in_progress').expect(409);

    const feedback = {
      interview_id, technical_skills_rating: 5, communication_rating: 4, cultural_fit_rating: '', overall_rating: 5,
      strengths: 'Clear thinker', areas_for_improvement: '', recommendation: 'hire', detailed_feedback: 'Great'
    };
    await as('associate').post('/interview/feedback').send(feedback).expect(201);
    await as('associate').post('/interview/feedback').send(feedback).expect(400);
    const { data } = (await as('freelancer').get('/interview/my-feedback').expect(200)).body;
    expect(data.summary).toMatchObject({ feedbackReceived: 1, averageRating: 5, hireRecommendations: 1 });
    expect(data.interviews[0]).toMatchObject({ strengths: 'Clear thinker', recommendation: 'hire' });
    const [listed] = (await as('associate').get('/interview').expect(200)).body.interviews;
    expect(listed).toMatchObject({ duration_minutes: 45, interview_notes: 'Bring examples', status: 'completed' });
  });

  it('hires with a contract that both sides can open', async () => {
    const hire = () => as('associate').post('/hiring/hire')
      .field('request_id', ids.request).field('freelancer_id', ids.freelancer).field('project_title', 'Portal')
      .field('agreed_rate', '500').field('rate_type', 'hourly').field('start_date', '2026-01-01').field('expected_end_date', '2099-01-01')
      .attach('contract_pdf', PDF, 'contract.pdf');
    await hire().expect(201);
    await hire().expect(400);
    expect((await db.query(`SELECT 1 FROM "Stored_File" WHERE folder = 'contracts'`)).rowCount).toBe(1);

    const history = (await as('freelancer').get('/freelancer/hiring/history').expect(200)).body;
    const [contract] = Object.values(history).find(Array.isArray);
    expect((await download(contract.contract_pdf_path).expect(200)).body.equals(PDF)).toBe(true);
    await as('freelancer').post(`/freelancer/contract/${contract.hire_id}/upload-signed`).attach('signed_contract', PDF, 'signed.pdf').expect(200);
    const [hired] = (await as('associate').get('/associate/hired-freelancers').expect(200)).body.hired_freelancers;
    await download(hired.signed_contract_pdf_path).expect(200);
  });
});

describe('every page the web app loads', () => {
  const pages = {
    admin: [
      '/admin/stats', '/admin/reports', '/admin/associates', '/admin/freelancers?availability_status=all&approval_status=all',
      '/admin/freelancers?search=Thandi&skills=React&min_experience=0&page=1&limit=10', '/admin/associate-requests?status=pending',
      '/admin/analytics/registration-trends?days=30', '/admin/analytics/cv-upload-trends?days=30', '/admin/analytics/message-trends?days=30',
      '/admin/analytics/hired-freelancers-trends?days=30', '/admin/analytics/visitor-data?days=30', '/admin/analytics/interview-feedback?timeRange=30',
      '/admin/analytics/skills-demand', '/admin/analytics/top-skills', '/admin/analytics/user-activity-status',
      '/admin/analytics/user-communication-activity', '/admin/analytics/user-type-distribution', '/search/skills'
    ],
    staff: ['/admin/associate-requests', '/hiring/recent-hires', '/hiring/stats', '/associate-request/requests'],
    associate: ['/associate/profile', '/associate/activity', '/associate/freelancer-requests', '/message/conversations', '/search/skills', '/interview?status=completed',
      '/search/freelancers?keyword=React&skills=React&min_experience=0', '/search/freelancers/by-skill/1'],
    freelancer: ['/freelancer/activity', '/freelancer/hiring/stats', '/interview?status=completed', '/message/conversations', '/search/associates?keyword=lee&industry=soft']
  };
  const all = Object.entries(pages).flatMap(([who, paths]) => paths.map((path) => [who, path]));

  it.each(all)('%s: %s', async (who, path) => {
    const res = await as(who).get(path);
    expect({ status: res.status, message: res.body.message, error: res.body.error }).toMatchObject({ status: 200 });
    expect(res.body.success).toBe(true);
  });

  it('counts what really happened', async () => {
    const { data } = (await as('admin').get('/admin/reports')).body;
    expect(data.accounts).toMatchObject({ total: 4, freelancers: 1, associates: 1 });
    expect(data.hiring).toMatchObject({ requests: 1, requests_answered: 1, interviews_completed: 1, hires: 1 });
    expect(data.messages.last_30d).toBe(22);
    const [skill] = (await as('admin').get('/admin/analytics/skills-demand')).body.data;
    expect(skill).toMatchObject({ skill: 'React', count: 1 });
  });

  it('keeps admin pages away from everyone else', async () => {
    for (const who of ['freelancer', 'associate']) await as(who).get('/admin/reports').expect(403);
  });

  it('marks a finished contract as completed', async () => {
    await db.query(`UPDATE "Freelancer_Hire" SET expected_end_date = CURRENT_DATE - 1`);
    await as('admin').post('/hiring/check-expired-contracts').expect(200);
    expect((await db.query('SELECT status FROM "Freelancer_Hire"')).rows[0].status).toBe('completed');
  });
});

it('slows down password guessing', async () => {
  process.env.TEST_RATE_LIMITS = '1';
  const guess = () => request(server).post('/api/auth/login').send({ email: 'admin@example.com', password: 'wrong' });
  for (let i = 0; i < 10; i += 1) await guess().expect(401);
  await guess().expect(429);
  delete process.env.TEST_RATE_LIMITS;
});

describe('demo', () => {
  afterAll(() => delete process.env.DEMO_DATA);

  it('stays closed unless it is switched on', async () => {
    await request(server).post('/api/auth/demo').send({ role: 'associate' }).expect(404);
  });

  it('can be rebuilt over itself and signs in as a company or a freelancer', async () => {
    process.env.DEMO_DATA = 'true';
    await seedDemo();
    await seedDemo();
    for (const [role, path] of [['associate', '/associate/freelancer-requests'], ['freelancer', '/freelancer/hiring/history']]) {
      const res = await request(server).post('/api/auth/demo').send({ role }).expect(200);
      tokens.demo = res.body.token;
      expect(res.body.user.user_type).toBe(role);
      await as('demo').get(path).expect(200);
    }
    for (const role of ['admin', 'ecs_employee', 'constructor', undefined]) {
      await request(server).post('/api/auth/demo').send({ role }).expect(404);
    }
  });
});
