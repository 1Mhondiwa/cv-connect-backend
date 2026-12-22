process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

jest.mock('../config/database', () => ({
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
  testConnection: jest.fn().mockResolvedValue(false),
  query: jest.fn()
}));

const http = require('http');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { io: connectClient } = require('socket.io-client');
const db = require('../config/database');
const { app } = require('../app');
const { attachRealtime } = require('../realtime');

const ASSOCIATE = 1;
const FREELANCER = 2;
const OUTSIDER = 3;
const SUSPENDED = 4;

const users = {
  [ASSOCIATE]: { user_id: ASSOCIATE, user_type: 'associate', is_active: true },
  [FREELANCER]: { user_id: FREELANCER, user_type: 'freelancer', is_active: true },
  [OUTSIDER]: { user_id: OUTSIDER, user_type: 'freelancer', is_active: true },
  [SUSPENDED]: { user_id: SUSPENDED, user_type: 'freelancer', is_active: false }
};
const people = { associate_user_id: ASSOCIATE, freelancer_user_id: FREELANCER };

let interviews;
const rows = (...items) => ({ rows: items.filter(Boolean), rowCount: items.filter(Boolean).length });

// Answers by what each query reads, so the tests don't depend on query order.
const answer = async (sql, params) => {
  if (sql.includes('FROM "User" WHERE user_id')) return rows(users[params[0]]);
  if (sql.includes('INSERT INTO "Message"')) {
    return rows({ message_id: 50, conversation_id: Number(params[0]), sender_id: params[1], content: params[2] });
  }
  if (sql.includes('FROM "Message" m') && sql.includes('WHERE m.message_id')) {
    return rows({ message_id: Number(params[0]), conversation_id: 7, sender_id: ASSOCIATE, ...people });
  }
  if (sql.includes('FROM "Message" m')) return rows({ message_id: 12 }, { message_id: 11 }, { message_id: 10 });
  if (sql.includes('SELECT COUNT(*)')) return rows({ count: '3' });
  if (sql.includes('FROM "Conversation" c')) return rows(Number(params[0]) === 7 ? people : undefined);
  if (sql.includes('FROM "Interview" i')) return rows(interviews[params[0]]);
  return rows();
};

const tokenFor = (userId, options) => jwt.sign({ userId }, process.env.JWT_SECRET, options);
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));
const pause = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
const join = (socket, interviewId) => socket.timeout(2000).emitWithAck('call:join', { interviewId });

describe('Live connection', () => {
  let server;
  let io;
  let url;
  let sockets;

  const open = (token) => {
    const socket = connectClient(url, { auth: { token }, transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    return socket;
  };
  const connectAs = async (userId) => {
    const socket = open(tokenFor(userId));
    await next(socket, 'connect');
    return socket;
  };

  beforeAll(async () => {
    server = http.createServer(app);
    io = attachRealtime(server);
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://localhost:${server.address().port}`;
  });

  afterAll(async () => {
    await io.close();
    delete global.io;
  });

  beforeEach(() => {
    sockets = [];
    interviews = { 5: { interview_id: 5, interview_type: 'video', status: 'scheduled', ...people } };
    db.query.mockReset();
    db.query.mockImplementation(answer);
  });

  afterEach(async () => {
    sockets.forEach((socket) => socket.disconnect());
    await pause(30);
  });

  describe('signing in', () => {
    it.each([
      ['no token', () => undefined],
      ['a made-up token', () => 'not-a-token'],
      ['a token signed with another secret', () => jwt.sign({ userId: ASSOCIATE }, 'other')],
      ['an expired token', () => tokenFor(ASSOCIATE, { expiresIn: -10 })],
      ['a suspended account', () => tokenFor(SUSPENDED)],
      ['an unknown account', () => tokenFor(99)]
    ])('refuses %s', async (_name, token) => {
      const error = await next(open(token()), 'connect_error');
      expect(error.message).toBe('Authentication required');
    });
  });

  describe('messages', () => {
    it('delivers a message to both people and nobody else', async () => {
      const [associate, freelancer, outsider] = await Promise.all([ASSOCIATE, FREELANCER, OUTSIDER].map(connectAs));
      const overheard = jest.fn();
      outsider.on('receive_message', overheard);
      const received = Promise.all([next(associate, 'receive_message'), next(freelancer, 'receive_message')]);

      const response = await request(server)
        .post('/api/message/conversations/7/messages')
        .set('Authorization', `Bearer ${tokenFor(ASSOCIATE)}`)
        .send({ content: 'Hello' });

      expect(response.status).toBe(201);
      for (const message of await received) {
        expect(message).toMatchObject({ message_id: 50, conversation_id: 7, sender_id: ASSOCIATE, content: 'Hello' });
      }
      await pause();
      expect(overheard).not.toHaveBeenCalled();
    });

    it('does not push a message from someone outside the conversation', async () => {
      const freelancer = await connectAs(FREELANCER);
      const received = jest.fn();
      freelancer.on('receive_message', received);

      const response = await request(server)
        .post('/api/message/conversations/7/messages')
        .set('Authorization', `Bearer ${tokenFor(OUTSIDER)}`)
        .send({ content: 'Hello' });

      expect(response.status).toBe(403);
      await pause();
      expect(received).not.toHaveBeenCalled();
    });

    it('ignores the old events that let a client pick its own identity', async () => {
      const [freelancer, outsider] = await Promise.all([FREELANCER, OUTSIDER].map(connectAs));
      const received = jest.fn();
      freelancer.on('receive_message', received);
      const overheard = jest.fn();
      outsider.on('notification', overheard);

      outsider.emit('send_message', { conversation_id: 7, sender_id: ASSOCIATE, content: 'Fake' });
      outsider.emit('join_user_room', FREELANCER);
      await pause();
      io.to(`user_${FREELANCER}`).emit('notification', { title: 'Private' });
      await pause();

      expect(received).not.toHaveBeenCalled();
      expect(overheard).not.toHaveBeenCalled();
      expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining('INSERT INTO "Message"'), expect.anything());
    });

    it('tells the other person when a message is deleted', async () => {
      const freelancer = await connectAs(FREELANCER);
      const deleted = next(freelancer, 'message_deleted');
      await request(server).delete('/api/message/messages/50').set('Authorization', `Bearer ${tokenFor(ASSOCIATE)}`).expect(200);
      expect(await deleted).toEqual({ message_id: 50, conversation_id: 7 });
    });

    it('returns the newest page, oldest message first', async () => {
      const response = await request(server)
        .get('/api/message/conversations/7/messages')
        .set('Authorization', `Bearer ${tokenFor(FREELANCER)}`);
      expect(response.body.messages.map((message) => message.message_id)).toEqual([10, 11, 12]);
      expect(db.query).toHaveBeenCalledWith(expect.stringContaining('ORDER BY m.sent_at DESC'), expect.anything());
    });

    it('shows typing to the other person, under the real sender', async () => {
      const [associate, freelancer, outsider] = await Promise.all([ASSOCIATE, FREELANCER, OUTSIDER].map(connectAs));
      const typing = jest.fn();
      freelancer.on('user_typing', typing);
      outsider.emit('typing', { conversation_id: 7, user_id: ASSOCIATE, typing: true });
      await pause();
      expect(typing).not.toHaveBeenCalled();

      associate.emit('typing', { conversation_id: 7, user_id: OUTSIDER, typing: true });
      await pause();
      expect(typing).toHaveBeenCalledWith({ conversation_id: 7, user_id: ASSOCIATE, typing: true });
    });
  });

  describe('calls', () => {
    it('introduces the two people and passes signals between them', async () => {
      const [associate, freelancer] = await Promise.all([ASSOCIATE, FREELANCER].map(connectAs));
      const first = await join(associate, 5);
      expect(first).toMatchObject({ ok: true, peerPresent: false });
      expect(first.iceServers[0].urls[0]).toMatch(/^stun:/);

      const arrival = next(associate, 'call:peer-joined');
      expect(await join(freelancer, 5)).toMatchObject({ ok: true, peerPresent: true });
      expect(await arrival).toEqual({ interviewId: 5 });

      const offer = next(freelancer, 'call:signal');
      associate.emit('call:signal', { interviewId: 5, description: { type: 'offer', sdp: 'x' } });
      expect(await offer).toMatchObject({ interviewId: 5, description: { type: 'offer', sdp: 'x' } });
    });

    it('refuses everyone who is not on the interview', async () => {
      const outsider = await connectAs(OUTSIDER);
      expect(await join(outsider, 5)).toEqual({ ok: false, message: 'Interview not found' });
      expect(await join(outsider, 404)).toEqual({ ok: false, message: 'Interview not found' });
      expect(await join(outsider, 'interview-5')).toEqual({ ok: false, message: 'Interview not found' });
    });

    it.each([
      ['an interview that has ended', { status: 'completed' }, 'This interview has ended'],
      ['a cancelled interview', { status: 'cancelled' }, 'This interview has ended'],
      ['a phone interview', { interview_type: 'phone' }, 'This is not a video interview']
    ])('refuses %s', async (_name, change, message) => {
      Object.assign(interviews[5], change);
      expect(await join(await connectAs(ASSOCIATE), 5)).toEqual({ ok: false, message });
    });

    it('drops signals from anyone who has not joined', async () => {
      const [associate, freelancer, outsider] = await Promise.all([ASSOCIATE, FREELANCER, OUTSIDER].map(connectAs));
      await join(associate, 5);
      const signals = jest.fn();
      associate.on('call:signal', signals);
      outsider.emit('call:signal', { interviewId: 5, description: { type: 'offer' } });
      freelancer.emit('call:signal', { interviewId: 5, description: { type: 'offer' } });
      await pause();
      expect(signals).not.toHaveBeenCalled();
    });

    it('tells the other person when someone leaves or loses the connection', async () => {
      const [associate, freelancer] = await Promise.all([ASSOCIATE, FREELANCER].map(connectAs));
      await join(associate, 5);
      await join(freelancer, 5);
      let left = next(associate, 'call:peer-left');
      freelancer.emit('call:leave', { interviewId: 5 });
      expect(await left).toEqual({ interviewId: 5 });

      await join(freelancer, 5);
      left = next(associate, 'call:peer-left');
      freelancer.disconnect();
      expect(await left).toEqual({ interviewId: 5 });
    });

    it('moves the call to the newest device', async () => {
      const [first, second] = await Promise.all([ASSOCIATE, ASSOCIATE].map(connectAs));
      await join(first, 5);
      const replaced = next(first, 'call:replaced');
      expect(await join(second, 5)).toMatchObject({ ok: true, peerPresent: false });
      expect(await replaced).toEqual({ interviewId: 5 });

      const freelancer = await connectAs(FREELANCER);
      const arrival = next(second, 'call:peer-joined');
      await join(freelancer, 5);
      const left = jest.fn();
      freelancer.on('call:peer-left', left);
      expect(await arrival).toEqual({ interviewId: 5 });
      first.disconnect();
      await pause();
      expect(left).not.toHaveBeenCalled();
    });

    it('lets only the company end the call for both', async () => {
      const [associate, freelancer] = await Promise.all([ASSOCIATE, FREELANCER].map(connectAs));
      await join(associate, 5);
      await join(freelancer, 5);
      const associateEnded = jest.fn();
      associate.on('call:ended', associateEnded);
      freelancer.emit('call:end', { interviewId: 5 });
      await pause();
      expect(associateEnded).not.toHaveBeenCalled();

      const ended = next(freelancer, 'call:ended');
      associate.emit('call:end', { interviewId: 5 });
      expect(await ended).toEqual({ interviewId: 5 });
    });

    it('offers a TURN relay when one is configured', async () => {
      Object.assign(process.env, { TURN_URLS: 'turn:a.example:3478, turns:a.example:5349', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'c' });
      const { iceServers } = await join(await connectAs(ASSOCIATE), 5);
      ['TURN_URLS', 'TURN_USERNAME', 'TURN_CREDENTIAL'].forEach((name) => delete process.env[name]);
      expect(iceServers[1]).toEqual({ urls: ['turn:a.example:3478', 'turns:a.example:5349'], username: 'u', credential: 'c' });
    });
  });

  it('pushes an interview change to both people', async () => {
    db.pool.connect.mockResolvedValue({ query: jest.fn(answer), release: jest.fn() });
    const [associate, freelancer] = await Promise.all([ASSOCIATE, FREELANCER].map(connectAs));
    const updates = Promise.all([next(associate, 'interview_updated'), next(freelancer, 'interview_updated')]);
    await request(server)
      .put('/api/interview/status')
      .set('Authorization', `Bearer ${tokenFor(ASSOCIATE)}`)
      .send({ interview_id: 5, status: 'in_progress' })
      .expect(200);
    expect(await updates).toEqual([
      { interview_id: 5, status: 'in_progress' },
      { interview_id: 5, status: 'in_progress' }
    ]);
  });
});
