const db = require('../config/database');
const { hash } = require('../utils/tokens');

// Keeps the counts of express-rate-limit in the database, so that several
// copies of the server count together. Addresses are only stored as a hash.
class PgRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
  }

  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  keyFor(address) {
    return `${this.prefix}:${hash(address)}`;
  }

  async increment(address) {
    const { rows: [count] } = await db.query(
      `INSERT INTO rate_limits AS r (key, hits, resets_at) VALUES ($1, 1, NOW() + $2 * INTERVAL '1 millisecond')
       ON CONFLICT (key) DO UPDATE
       SET hits = CASE WHEN r.resets_at > NOW() THEN r.hits + 1 ELSE 1 END,
           resets_at = CASE WHEN r.resets_at > NOW() THEN r.resets_at ELSE EXCLUDED.resets_at END
       RETURNING hits, resets_at`,
      [this.keyFor(address), this.windowMs]
    );
    return { totalHits: count.hits, resetTime: count.resets_at };
  }

  async decrement(address) {
    await db.query('UPDATE rate_limits SET hits = hits - 1 WHERE key = $1 AND hits > 0', [this.keyFor(address)]);
  }

  async resetKey(address) {
    await db.query('DELETE FROM rate_limits WHERE key = $1', [this.keyFor(address)]);
  }
}

module.exports = { PgRateLimitStore };
