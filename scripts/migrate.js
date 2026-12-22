// Applies every migration that has not run yet, in filename order.
require('../src/config/env');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { directConnection } = require('../src/config/database');

const migrationsDir = path.join(__dirname, '..', 'migrations');
// Any fixed number: it stops two servers from migrating at the same time.
const LOCK_ID = 724001;

const migrate = async () => {
  // The lock belongs to a connection, so this cannot go through a shared pool
  const client = new Client(directConnection);
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((row) => row.name));
    const pending = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql') && !done.has(name)).sort();

    for (const name of pending) {
      try {
        await client.query('BEGIN');
        await client.query(fs.readFileSync(path.join(migrationsDir, name), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`${name}: ${error.message}`, { cause: error });
      }
    }
    return pending;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
    await client.end();
  }
};

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .then((names) => console.log(names.length ? `Applied ${names.join(', ')}` : 'Database is up to date'))
    .catch((error) => {
      console.error(`Migration failed: ${error.message}`);
      process.exitCode = 1;
    });
}
