// Two copies of the server on one database, as on a serverless host
const { spawn } = require('child_process');
const { once } = require('events');
const net = require('net');
const path = require('path');
const { as, askForTalent, createAdmin, createCompany, createFreelancer, openSocket, planInterview, recommend, startApi } = require('../helpers/api');

startApi();

let second;
let company;
let freelancer;
let here;
let there;

const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

const findFreePort = async () => {
  const probe = net.createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  return port;
};

beforeAll(async () => {
  const PORT = await findFreePort();
  second = spawn('node', [path.join(__dirname, '../../src/server.js')], { env: { ...process.env, PORT, LOG_LEVEL: 'info' } });
  // Never leave it running when a test run is cut short
  process.once('exit', () => second.kill());
  await new Promise((resolve) => second.stdout.on('data', (line) => String(line).includes('listening') && resolve()));
  [company, freelancer] = [await createCompany(), await createFreelancer()];
  here = openSocket(company.token);
  there = openSocket(freelancer.token, PORT);
  await Promise.all([next(here, 'connect'), next(there, 'connect')]);
});

afterAll(async () => {
  here.disconnect();
  there.disconnect();
  second.kill();
  await new Promise((resolve) => second.once('exit', resolve));
});

it('delivers a message to someone on the other server', async () => {
  const { body } = await as(company).post('/message/conversations').send({ freelancer_id: freelancer.freelancer_id });
  const arrived = next(there, 'receive_message');
  await as(company).post(`/message/conversations/${body.conversation.conversation_id}/messages`).send({ content: 'Hello' }).expect(201);
  expect((await arrived).content).toBe('Hello');
});

it('connects a call between the two, with every signal in order', async () => {
  const requestId = await askForTalent(company);
  await recommend(await createAdmin(), requestId, freelancer).expect(200);
  const interviewId = await planInterview(company, requestId, freelancer);
  const join = (socket) => socket.timeout(3000).emitWithAck('call:join', { interviewId });
  expect(await join(here)).toMatchObject({ ok: true, peerPresent: false });
  const arrival = next(here, 'call:peer-joined');
  expect(await join(there)).toMatchObject({ ok: true, peerPresent: true });
  await arrival;

  // A real offer is larger than PostgreSQL can carry in one notification
  const sdp = 'x'.repeat(12_000);
  const received = [];
  const all = new Promise((resolve) => {
    there.on('call:signal', ({ description, candidate }) => {
      received.push(description?.sdp.length ?? candidate);
      if (received.length === 21) resolve();
    });
  });
  here.emit('call:signal', { interviewId, description: { type: 'offer', sdp } });
  for (let candidate = 1; candidate <= 20; candidate += 1) here.emit('call:signal', { interviewId, candidate });
  await all;
  expect(received).toEqual([12_000, ...Array.from({ length: 20 }, (_, index) => index + 1)]);
});
