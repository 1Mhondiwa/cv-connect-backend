const { Client } = require('pg');
const db = require('../../src/config/database');
const { migrate } = require('../../scripts/migrate');

const createIfMissing = async () => {
  const url = new URL(process.env.DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.href });
  await client.connect();
  const { rowCount: exists } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!exists) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  await client.end();
};

// Gives the test file an empty database with the current schema.
const resetDatabase = async () => {
  await createIfMissing();
  await db.query('DROP SCHEMA IF EXISTS public CASCADE');
  await db.query('CREATE SCHEMA public');
  await migrate();
};

module.exports = { resetDatabase };
