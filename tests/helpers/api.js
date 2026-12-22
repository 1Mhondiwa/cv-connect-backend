// A running API on an empty database, and short ways to set a scene.
const http = require('http');
const request = require('supertest');
const { io: connectClient } = require('socket.io-client');
const { app } = require('../../src/app');
const db = require('../../src/config/database');
const { attachRealtime } = require('../../src/realtime');
const accounts = require('../../src/services/accounts');
const { createToken } = require('../../src/utils/tokens');
const { resetDatabase } = require('./database');

const PASSWORD = 'Strong!Pass42';
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

// How long a call waits for someone whose connection dropped
const RETURN_TIME = 300;

let server;
let io;

// Call once at the top of a test file.
const startApi = () => {
  beforeAll(async () => {
    await resetDatabase();
    server = http.createServer(app);
    io = attachRealtime(server, { returnTime: RETURN_TIME });
    await new Promise((resolve) => server.listen(0, resolve));
  });
  afterAll(async () => {
    await io.close();
    await new Promise((resolve) => setTimeout(resolve, RETURN_TIME + 200));
    await db.pool.end();
  });
};

const visitor = () => request(server);

// Requests signed in as one person: `as(company).get('/associate/profile')`
const as = ({ token }) => {
  const call = (method) => (path) => visitor()[method](`/api${path}`).set('Authorization', `Bearer ${token}`);
  return { get: call('get'), post: call('post'), put: call('put'), delete: call('delete') };
};

let count = 0;
const person = async (create, email, details) => {
  count += 1;
  const userId = await create({ email: email || `person${count}@example.com`, password: PASSWORD, phone: '0820000000', ...details });
  return { ...(await accounts.findUser(userId)), token: createToken(userId) };
};

const createAdmin = (email) => person(accounts.createAdmin, email);

const createEmployee = (email) => person(accounts.createEmployee, email, { first_name: 'Sam', last_name: 'Dube' });

const createFreelancer = (details = {}) =>
  person(accounts.createFreelancer, details.email, { first_name: 'Thandi', last_name: 'Nkosi', ...details });

const createCompany = async ({ email = `company${(count += 1)}@example.com`, name = 'Acme' } = {}) => {
  await accounts.createAssociate(db, { email, company_name: name, industry: 'Software', contact_person: 'Lee Adams', phone: '0110000000' }, PASSWORD);
  const { rows: [{ user_id: userId }] } = await db.query('SELECT user_id FROM users WHERE email = $1', [email]);
  return { ...(await accounts.findUser(userId)), token: createToken(userId) };
};

const askForTalent = async (company, details = {}) => {
  const { body } = await as(company).post('/associate/freelancer-request').send({
    title: 'React developer', description: 'Build our portal', required_skills: ['React'], min_experience: 1, urgency_level: 'high', ...details
  }).expect(201);
  return body.request_id;
};

const recommend = (staff, requestId, ...freelancers) =>
  as(staff).post(`/admin/associate-requests/${requestId}/recommendations`).send({
    freelancer_ids: freelancers.map((freelancer) => freelancer.freelancer_id), admin_notes: 'Strong match', highlighted_freelancers: []
  });

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

const planInterview = async (company, requestId, freelancer, details = {}) => {
  const { body } = await as(company).post('/interview/schedule').send({
    request_id: requestId, freelancer_id: freelancer.freelancer_id, interview_type: 'video', scheduled_date: tomorrow(), ...details
  }).expect(201);
  return body.data.interview_id;
};

const download = (path) =>
  visitor().get(path).buffer(true).parse((res, done) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  });

const openSocket = (token, port = server.address().port) =>
  connectClient(`http://localhost:${port}`, { auth: { token }, transports: ['websocket'], reconnection: false });

module.exports = {
  PASSWORD, PDF, PNG, startApi, visitor, as, createAdmin, createEmployee, createFreelancer, createCompany,
  askForTalent, recommend, planInterview, tomorrow, download, openSocket
};
