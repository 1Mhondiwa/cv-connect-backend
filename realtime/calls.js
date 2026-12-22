// realtime/calls.js
// Signaling for interview video calls. Audio and video travel directly between
// the two people; this only introduces them to each other. A call belongs to
// one interview and admits exactly the company and the freelancer on it.
const db = require('../config/database');
const logger = require('../utils/logger');

const CLOSED_STATUSES = ['completed', 'cancelled'];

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

const findInterview = async (interviewId) => {
  const result = await db.query(
    `SELECT i.interview_id, i.interview_type, i.status,
            a.user_id AS associate_user_id, f.user_id AS freelancer_user_id
     FROM "Interview" i
     JOIN "Associate" a ON i.associate_id = a.associate_id
     JOIN "Freelancer" f ON i.freelancer_id = f.freelancer_id
     WHERE i.interview_id = $1`,
    [interviewId]
  );
  return result.rows[0];
};

const createCalls = (io) => {
  // interview id -> Map(user id -> socket id)
  const calls = new Map();

  const peerOf = (interviewId, userId) => {
    for (const [memberId, socketId] of calls.get(interviewId) || []) {
      if (memberId !== userId) return socketId;
    }
    return undefined;
  };

  const isInCall = (socket, interviewId) =>
    calls.get(interviewId)?.get(socket.user.user_id) === socket.id;

  const leave = (socket, interviewId) => {
    if (!isInCall(socket, interviewId)) return;
    const members = calls.get(interviewId);
    members.delete(socket.user.user_id);
    if (members.size === 0) calls.delete(interviewId);
    const peer = peerOf(interviewId, socket.user.user_id);
    if (peer) io.to(peer).emit('call:peer-left', { interviewId });
  };

  const register = (socket) => {
    const userId = socket.user.user_id;
    const joined = new Set();

    socket.on('call:join', async (data, reply) => {
      if (typeof reply !== 'function') return;
      const interviewId = Number(data?.interviewId);
      const refuse = (message) => reply({ ok: false, message });
      if (!Number.isInteger(interviewId)) return refuse('Interview not found');

      try {
        const interview = await findInterview(interviewId);
        const isAssociate = interview?.associate_user_id === userId;
        // The same answer for "does not exist" and "not yours".
        if (!interview || (!isAssociate && interview.freelancer_user_id !== userId)) {
          return refuse('Interview not found');
        }
        if (interview.interview_type !== 'video') return refuse('This is not a video interview');
        if (CLOSED_STATUSES.includes(interview.status)) return refuse('This interview has ended');
        if (!socket.connected) return undefined;

        if (!calls.has(interviewId)) calls.set(interviewId, new Map());
        const members = calls.get(interviewId);

        // One device per person: the newest one takes over.
        const previous = members.get(userId);
        if (previous && previous !== socket.id) {
          io.to(previous).emit('call:replaced', { interviewId });
        }
        members.set(userId, socket.id);
        joined.add(interviewId);

        // Whoever is already there makes the offer, so the two never collide.
        const peer = peerOf(interviewId, userId);
        reply({ ok: true, iceServers: iceServers(), peerPresent: Boolean(peer) });
        if (peer) io.to(peer).emit('call:peer-joined', { interviewId });
      } catch (error) {
        logger.error('Join call error:', error);
        refuse('Could not join the call. Please try again.');
      }
      return undefined;
    });

    socket.on('call:signal', (data) => {
      const interviewId = Number(data?.interviewId);
      if (!isInCall(socket, interviewId)) return;
      const peer = peerOf(interviewId, userId);
      if (!peer) return;
      const { description, candidate } = data;
      io.to(peer).emit('call:signal', { interviewId, description, candidate });
    });

    socket.on('call:leave', (data) => leave(socket, Number(data?.interviewId)));

    // The company can close the call for both sides.
    socket.on('call:end', (data) => {
      const interviewId = Number(data?.interviewId);
      if (socket.user.user_type !== 'associate' || !isInCall(socket, interviewId)) return;
      const peer = peerOf(interviewId, userId);
      if (peer) io.to(peer).emit('call:ended', { interviewId });
      calls.delete(interviewId);
    });

    socket.on('disconnect', () => joined.forEach((interviewId) => leave(socket, interviewId)));
  };

  return { register };
};

module.exports = { createCalls, iceServers };
