// Who is in which video call. A call belongs to one interview and admits
// exactly the company and the freelancer on it, each on one device.
const db = require('../config/database');
const { CLOSED, findInterview } = require('./interviews');
const { badRequest, conflict, notFound } = require('../utils/errors');

const findPeer = async (interviewId, connectionId, client = db) => {
  const { rows } = await client.query(
    `SELECT peer.connection_id
     FROM call_members me
     JOIN call_members peer ON peer.interview_id = me.interview_id AND peer.user_id <> me.user_id
     WHERE me.interview_id = $1 AND me.connection_id = $2`,
    [interviewId, connectionId]
  );
  return rows[0]?.connection_id;
};

// Returns the connection of the other person, and of this person's previous
// device. Reading the interview locks it, so two people who join at the same
// moment still see each other.
const join = (interviewId, userId, connectionId) =>
  db.transaction(async (client) => {
    const interview = await findInterview(interviewId, client);
    // The same answer for "does not exist" and "not yours"
    if (![interview?.associate_user_id, interview?.freelancer_user_id].includes(userId)) throw notFound('Interview not found');
    if (interview.interview_type !== 'video') throw badRequest('This is not a video interview');
    if (CLOSED.includes(interview.status)) throw conflict('This interview has ended');

    const { rows: [previous] } = await client.query(
      'SELECT connection_id FROM call_members WHERE interview_id = $1 AND user_id = $2',
      [interviewId, userId]
    );
    await client.query(
      `INSERT INTO call_members (interview_id, user_id, connection_id) VALUES ($1, $2, $3)
       ON CONFLICT (interview_id, user_id) DO UPDATE SET connection_id = EXCLUDED.connection_id, joined_at = NOW()`,
      [interviewId, userId, connectionId]
    );
    return { peer: await findPeer(interviewId, connectionId, client), previous: previous?.connection_id };
  });

// Both return the other person's connection. A connection that was replaced by
// a newer one has nothing to leave or end any more.
const leave = async (interviewId, connectionId) => {
  const peer = await findPeer(interviewId, connectionId);
  const { rowCount } = await db.query('DELETE FROM call_members WHERE interview_id = $1 AND connection_id = $2', [interviewId, connectionId]);
  return rowCount > 0 ? peer : undefined;
};

const end = async (interviewId, connectionId) => {
  const peer = await findPeer(interviewId, connectionId);
  await db.query(
    `DELETE FROM call_members WHERE interview_id = $1
     AND EXISTS (SELECT 1 FROM call_members WHERE interview_id = $1 AND connection_id = $2)`,
    [interviewId, connectionId]
  );
  return peer;
};

module.exports = { findPeer, join, leave, end };
