// Signaling for interview video calls. Audio and video travel directly between
// the two people; this only introduces them to each other.
const { waitUntil } = require('@vercel/functions');
const { setTimeout: wait } = require('timers/promises');
const calls = require('../services/calls');
const { emitTo } = require('../services/liveEvents');
const { HttpError } = require('../utils/errors');
const logger = require('../utils/logger');

// Hosts renew live connections every few minutes, and phones change networks.
// The call itself continues, so the other person only hears of it when someone
// does not come back. A browser can take ten seconds to notice the drop.
const RETURN_TIME = 20_000;

// STUN is enough on most home networks. Strict company networks need a TURN
// relay, configured through the environment.
const iceServers = () => {
  const servers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URLS) {
    servers.push({
      urls: process.env.TURN_URLS.split(',').map((url) => url.trim()).filter(Boolean),
      username: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL
    });
  }
  return servers;
};

const tell = async (connectionId, event, data) => {
  if (connectionId) await emitTo([connectionId], event, data);
};

const registerCalls = (socket, { returnTime = RETURN_TIME } = {}) => {
  const { user_id: userId, user_type: userType } = socket.user;
  const joined = new Set();
  let work = Promise.resolve();

  // One after another: a video call only starts when its signals keep their order.
  const on = (event, handle) =>
    socket.on(event, (data, reply) => {
      const interviewId = Number(data?.interviewId);
      if (!Number.isInteger(interviewId)) return;
      work = work
        .then(() => handle(interviewId, data, reply))
        .catch((error) => logger.error(`${event} failed:`, error));
    });

  const leave = async (interviewId) => {
    joined.delete(interviewId);
    await tell(await calls.leave(interviewId, socket.id), 'call:peer-left', { interviewId });
  };

  on('call:join', async (interviewId, { resuming }, reply) => {
    if (typeof reply !== 'function') return;
    try {
      const { peer, previous } = await calls.join(interviewId, userId, socket.id);
      joined.add(interviewId);
      if (previous !== socket.id) await tell(previous, 'call:replaced', { interviewId });
      // Whoever is already there makes the offer, so the two never collide
      reply({ ok: true, iceServers: iceServers(), peerPresent: Boolean(peer) });
      await tell(peer, 'call:peer-joined', { interviewId, resuming: Boolean(resuming) });
    } catch (error) {
      if (!(error instanceof HttpError)) logger.error('Join call error:', error);
      reply({ ok: false, message: error instanceof HttpError ? error.message : 'Could not join the call. Please try again.' });
    }
  });

  on('call:signal', async (interviewId, { description, candidate }) => {
    await tell(await calls.findPeer(interviewId, socket.id), 'call:signal', { interviewId, description, candidate });
  });

  on('call:leave', leave);

  // The company can close the call for both sides.
  on('call:end', async (interviewId) => {
    if (userType !== 'associate') return;
    joined.delete(interviewId);
    await tell(await calls.end(interviewId, socket.id), 'call:ended', { interviewId });
  });

  socket.on('disconnect', () => {
    const leaveLater = async () => {
      await wait(returnTime);
      await work;
      await Promise.all([...joined].map(leave));
    };
    if (joined.size > 0) waitUntil(leaveLater().catch((error) => logger.error('Leaving a call failed:', error)));
  });
};

module.exports = { registerCalls };
