// Sends events to people's screens. There can be several copies of the server,
// and the person may be connected to any of them, so events travel through
// PostgreSQL. Services send them after saving: a missed event costs nothing
// but a refresh.
const { Client } = require('pg');
const db = require('../config/database');
const logger = require('../utils/logger');

const CHANNEL = 'live_events';

const userRoom = (userId) => `user_${userId}`;

// A room is a user or one connection. Never fails the request it belongs to.
const emitTo = async (rooms, event, data) => {
  try {
    await db.query(
      `WITH saved AS (INSERT INTO live_events (rooms, event, data) VALUES ($1, $2, $3) RETURNING event_id)
       SELECT pg_notify('${CHANNEL}', event_id::text) FROM saved`,
      [rooms, event, JSON.stringify(data)]
    );
  } catch (error) {
    logger.error(`Could not send ${event}:`, error);
  }
};

const emitToUsers = (userIds, event, data) => emitTo([...new Set(userIds)].map(userRoom), event, data);

// Calls `deliver` for every event from any server, in the order they were sent.
// `onLost` runs once if the connection breaks. Returns a function that stops.
const listen = async (deliver, onLost) => {
  const client = new Client(db.directConnection);
  let work = Promise.resolve();
  let isStopped = false;

  const stop = async () => {
    isStopped = true;
    await client.end().catch(() => {});
  };
  const lose = (error) => {
    if (isStopped) return;
    logger.warn('The connection for live events was lost', error);
    stop();
    onLost();
  };
  const read = async (eventId) => {
    const { rows: [event] } = await client.query('SELECT rooms, event, data FROM live_events WHERE event_id = $1', [eventId]);
    if (event) deliver(event);
  };

  client.on('error', lose);
  client.on('end', () => lose());
  client.on('notification', ({ payload }) => {
    work = work.then(() => read(payload)).catch(lose);
  });
  await client.connect();
  await client.query(`LISTEN ${CHANNEL}`);
  return stop;
};

module.exports = { emitTo, emitToUsers, listen, userRoom };
