const { attachDatabasePool } = require('@vercel/functions');
const { Pool, types } = require('pg');
const logger = require('../utils/logger');

// A DATE is a day, not a moment. Kept as '2026-01-31', it cannot slip to the
// day before in another time zone.
types.setTypeParser(types.builtins.DATE, (day) => day);

// Hosts provide one DATABASE_URL. The separate values are handy on a laptop.
const connection = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: process.env.DB_SSL === 'true'
    };

const pool = new Pool({
  ...connection,
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000
});

// Lets a serverless host close idle connections before it pauses the server
attachDatabasePool(pool);
// Without a listener, a connection that drops while idle would stop the server.
pool.on('error', (error) => logger.error('An idle database connection failed:', error));

// Listening for events needs a connection of its own, past any shared pool.
const directConnection = process.env.DATABASE_URL_UNPOOLED
  ? { connectionString: process.env.DATABASE_URL_UNPOOLED }
  : connection;

const query = (text, params) => pool.query(text, params);

// Runs `work` with one connection. Everything it changes is saved together, or
// not at all if it throws.
const transaction = async (work) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { directConnection, pool, query, transaction };
