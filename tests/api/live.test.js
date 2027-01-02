// Messages and video calls, over real connections
const jwt = require('jsonwebtoken');
const {
  as, askForTalent, createAdmin, createCompany, createFreelancer, openSocket, planInterview, recommend, startApi
} = require('../helpers/api');

startApi();

let admin;
let company;
let freelancer;
let outsider;
let conversationId;
let sockets = [];

beforeAll(async () => {
  [admin, company, freelancer, outsider] = [await createAdmin(), await createCompany(), await createFreelancer(), await createFreelancer()];
  const { body } = await as(company).post('/message/conversations').send({ freelancer_id: freelancer.freelancer_id }).expect(201);
  conversationId = body.conversation.conversation_id;
});

const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));
// Long enough for something that must not arrive
const pause = () => new Promise((resolve) => setTimeout(resolve, 80));

const open = (token) => {
  sockets.push(openSocket(token));
  return sockets.at(-1);
};
const connect = async (person) => {
  const socket = open(person.token);
  await next(socket, 'connect');
  return socket;
};
const listen = (socket, event) => {
  const heard = jest.fn();
  socket.on(event, heard);
  return heard;
};

afterEach(async () => {
  sockets.forEach((socket) => socket.disconnect());
  sockets = [];
  await pause();
});

const messagesPath = () => `/message/conversations/${conversationId}/messages`;
const say = (person, content) => as(person).post(messagesPath()).send({ content });

describe('the live connection', () => {
  it.each([
    ['no token', () => undefined],
    ['a token signed with another secret', () => jwt.sign({ userId: company.user_id }, 'other')],
    ['an expired token', () => jwt.sign({ userId: company.user_id }, process.env.JWT_SECRET, { expiresIn: -10 })],
    ['an unknown account', () => jwt.sign({ userId: 99999 }, process.env.JWT_SECRET)]
  ])('refuses %s', async (_name, token) => {
    expect((await next(open(token()), 'connect_error')).message).toBe('Authentication required');
  });

  it('refuses a deactivated account', async () => {
    const blocked = await createFreelancer();
    await as(admin).put(`/admin/users/${blocked.user_id}/toggle-active`).expect(200);
    expect((await next(open(blocked.token), 'connect_error')).message).toBe('Authentication required');
  });
});

describe('messages', () => {
  it('reach both people and nobody else', async () => {
    const [one, two, other] = await Promise.all([company, freelancer, outsider].map(connect));
    const overheard = listen(other, 'receive_message');
    const received = Promise.all([next(one, 'receive_message'), next(two, 'receive_message')]);
    await say(company, 'Hello').expect(201);
    for (const message of await received) {
      expect(message).toMatchObject({ conversation_id: conversationId, sender_id: company.user_id, content: 'Hello' });
    }
    await pause();
    expect(overheard).not.toHaveBeenCalled();
  });

  it('stay unread until the other person opens them', async () => {
    await say(company, 'Are you there?').expect(201);
    const countUnread = async (person) => (await as(person).get('/message/unread-count').expect(200)).body.total_unread;
    expect(await countUnread(freelancer)).toBeGreaterThan(0);
    expect(await countUnread(company)).toBe(0);

    const [conversation] = (await as(freelancer).get('/message/conversations').expect(200)).body.conversations;
    expect(conversation).toMatchObject({ associate_name: 'Lee Adams', associate_company: 'Acme', last_message: 'Are you there?' });
    await as(freelancer).put(`/message/conversations/${conversationId}/read`).expect(200);
    expect(await countUnread(freelancer)).toBe(0);
  });

  it('come in pages, newest page first and oldest message first', async () => {
    for (const content of ['one', 'two', 'three']) await say(freelancer, content).expect(201);
    const { body } = await as(company).get(`${messagesPath()}?limit=2`).expect(200);
    expect(body.messages.map((message) => message.content)).toEqual(['two', 'three']);
    expect(body.pagination.page).toBe(1);
  });

  it('can only be deleted by their sender', async () => {
    const { body: { data } } = await say(company, 'Oops').expect(201);
    const deleted = next(await connect(freelancer), 'message_deleted');
    await as(freelancer).delete(`/message/messages/${data.message_id}`).expect(403);
    await as(company).delete(`/message/messages/${data.message_id}`).expect(200);
    expect(await deleted).toEqual({ message_id: data.message_id, conversation_id: conversationId });
    await as(company).delete(`/message/messages/${data.message_id}`).expect(404);
  });

  it('share one conversation per pair, whoever starts it', async () => {
    const { body } = await as(freelancer).post('/message/conversations').send({ recipient_id: company.associate_id }).expect(200);
    expect(body.conversation.conversation_id).toBe(conversationId);
    await as(freelancer).post('/message/conversations').send({ recipient_id: 99999 }).expect(400);
    await as(freelancer).post('/message/conversations').send({}).expect(400);
  });

  it('are closed to everyone else', async () => {
    await say(outsider, 'Hi').expect(404);
    await as(outsider).get(messagesPath()).expect(404);
    await say(company, '   ').expect(400);
  });

  it('show typing under the real sender', async () => {
    const [one, two, other] = await Promise.all([company, freelancer, outsider].map(connect));
    const typing = listen(two, 'user_typing');
    other.emit('typing', { conversation_id: conversationId, user_id: company.user_id, typing: true });
    await pause();
    expect(typing).not.toHaveBeenCalled();
    one.emit('typing', { conversation_id: conversationId, user_id: outsider.user_id, typing: true });
    await pause();
    expect(typing).toHaveBeenCalledWith({ conversation_id: conversationId, user_id: company.user_id, typing: true });
  });
});

describe('video calls', () => {
  let requestId;
  let interviewId;
  beforeEach(async () => {
    requestId = await askForTalent(company);
    await recommend(admin, requestId, freelancer).expect(200);
    interviewId = await planInterview(company, requestId, freelancer);
  });

  const join = (socket, id = interviewId) => socket.timeout(2000).emitWithAck('call:join', { interviewId: id });
  const setStatus = (status) => as(company).put('/interview/status').send({ interview_id: interviewId, status }).expect(200);
  const connectBoth = () => Promise.all([company, freelancer].map(connect));

  it('introduce the two people and pass on what their browsers say', async () => {
    const [one, two] = await connectBoth();
    const first = await join(one);
    expect(first).toMatchObject({ ok: true, peerPresent: false });
    expect(first.iceServers[0].urls[0]).toMatch(/^stun:/);

    const arrival = next(one, 'call:peer-joined');
    expect(await join(two)).toMatchObject({ ok: true, peerPresent: true });
    expect(await arrival).toEqual({ interviewId, resuming: false });

    const offer = next(two, 'call:signal');
    one.emit('call:signal', { interviewId, description: { type: 'offer', sdp: 'x' } });
    expect(await offer).toMatchObject({ interviewId, description: { type: 'offer', sdp: 'x' } });
  });

  it('refuse everyone who is not on the interview', async () => {
    const other = await connect(outsider);
    for (const id of [interviewId, 99999]) expect(await join(other, id)).toEqual({ ok: false, message: 'Interview not found' });
  });

  it('refuse a closed interview and a phone interview', async () => {
    const one = await connect(company);
    await setStatus('cancelled');
    expect(await join(one)).toEqual({ ok: false, message: 'This interview has ended' });
    const phone = await planInterview(company, requestId, freelancer, { interview_type: 'phone' });
    expect(await join(one, phone)).toEqual({ ok: false, message: 'This is not a video interview' });
  });

  it('ignore signals from anyone who has not joined', async () => {
    const [one, two, other] = await Promise.all([company, freelancer, outsider].map(connect));
    await join(one);
    const signals = listen(one, 'call:signal');
    [two, other].forEach((socket) => socket.emit('call:signal', { interviewId, description: { type: 'offer' } }));
    await pause();
    expect(signals).not.toHaveBeenCalled();
  });

  it('say when the other person leaves or does not come back', async () => {
    const [one, two] = await connectBoth();
    await join(one);
    await join(two);
    let left = next(one, 'call:peer-left');
    two.emit('call:leave', { interviewId });
    expect(await left).toEqual({ interviewId });

    await join(two);
    left = next(one, 'call:peer-left');
    two.disconnect();
    expect(await left).toEqual({ interviewId });
  });

  it('continue when a connection is renewed', async () => {
    const [one, two] = await connectBoth();
    await join(one);
    const firstArrival = next(one, 'call:peer-joined');
    await join(two);
    expect(await firstArrival).toEqual({ interviewId, resuming: false });
    const left = listen(one, 'call:peer-left');
    two.disconnect();
    const renewed = await connect(freelancer);
    const arrival = next(one, 'call:peer-joined');
    await renewed.timeout(2000).emitWithAck('call:join', { interviewId, resuming: true });
    expect(await arrival).toEqual({ interviewId, resuming: true });
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(left).not.toHaveBeenCalled();
  });

  it('move to the newest device', async () => {
    const [first, second, two] = await Promise.all([company, company, freelancer].map(connect));
    await join(first);
    const replaced = next(first, 'call:replaced');
    expect(await join(second)).toMatchObject({ ok: true, peerPresent: false });
    expect(await replaced).toEqual({ interviewId });

    await join(two);
    const left = listen(two, 'call:peer-left');
    first.disconnect();
    await pause();
    expect(left).not.toHaveBeenCalled();
  });

  it('can be ended for both by the company only', async () => {
    const [one, two] = await connectBoth();
    await join(one);
    await join(two);
    const endedForCompany = listen(one, 'call:ended');
    two.emit('call:end', { interviewId });
    await pause();
    expect(endedForCompany).not.toHaveBeenCalled();

    const ended = next(two, 'call:ended');
    one.emit('call:end', { interviewId });
    expect(await ended).toEqual({ interviewId });
  });

  it('leave nobody behind when the company ends a call it was alone in', async () => {
    const [one, two] = await connectBoth();
    await join(one);
    one.emit('call:end', { interviewId });
    await pause();
    expect(await join(two)).toMatchObject({ ok: true, peerPresent: false });
  });

  it('offer a relay when one is set up', async () => {
    const relay = { TURN_URLS: 'turn:a.example:3478, turns:a.example:5349', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'c' };
    Object.assign(process.env, relay);
    const { iceServers } = await join(await connect(company));
    Object.keys(relay).forEach((name) => delete process.env[name]);
    expect(iceServers[1]).toEqual({ urls: ['turn:a.example:3478', 'turns:a.example:5349'], username: 'u', credential: 'c' });
  });

  it('show both people when the interview changes', async () => {
    const [one, two] = await connectBoth();
    const updates = Promise.all([next(one, 'interview_updated'), next(two, 'interview_updated')]);
    await setStatus('in_progress');
    const update = { interview_id: interviewId, status: 'in_progress' };
    expect(await updates).toEqual([update, update]);
  });
});
