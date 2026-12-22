const db = require('../../src/config/database');
const { PRIVATE_FOLDERS, signUploadPath } = require('../../src/utils/fileLinks');
const { migrate } = require('../../scripts/migrate');
const { createAdmin, as, startApi, visitor } = require('../helpers/api');

startApi();

it('says when it is healthy', async () => {
  const { body } = await visitor().get('/api/health').expect(200);
  expect(body.status).toBe('OK');
});

it('answers in JSON, also when something is wrong with the request', async () => {
  expect((await visitor().get('/api/nothing').expect(404)).body).toEqual({ success: false, message: 'Not found' });
  await visitor().post('/api/auth/login').set('Content-Type', 'application/json').send('{broken').expect(400);
  await visitor().post('/api/auth/login').expect(400);
});

it('hides the details of an unexpected error and writes them to the log', async () => {
  const admin = await createAdmin();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  await db.query('ALTER TABLE hires RENAME TO hires_away');
  const { body } = await as(admin).get('/hiring/stats').expect(500);
  await db.query('ALTER TABLE hires_away RENAME TO hires');
  expect(body).toEqual({ success: false, message: 'Internal server error' });
  expect(log.mock.calls[0][0]).toContain('GET /api/hiring/stats failed');
  log.mockRestore();
});

it('only lets the website read its answers', async () => {
  const allowed = await visitor().get('/api/health').set('Origin', 'http://localhost:3000');
  expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  const other = await visitor().get('/api/health').set('Origin', 'https://elsewhere.example');
  expect(other.headers['access-control-allow-origin']).toBeUndefined();
});

it('runs the nightly job only for the scheduler', async () => {
  const run = (secret) => visitor().get('/api/jobs/nightly').set('Authorization', `Bearer ${secret}`);
  await db.query(`INSERT INTO rate_limits (key, hits, resets_at) VALUES ('old', 1, NOW() - INTERVAL '1 minute')`);
  await run('wrong').expect(401);
  await run('cron-key-for-tests').expect(200);
  expect((await db.query('SELECT 1 FROM rate_limits')).rowCount).toBe(0);
});

it('applies each migration once', async () => {
  expect(await migrate()).toEqual([]);
});

describe('private files', () => {
  it.each(PRIVATE_FOLDERS)('in %s need a signed link', async (folder) => {
    await visitor().get(`/uploads/${folder}/a.pdf`).expect(403);
    await visitor().get(signUploadPath(`/uploads/${folder}/a.pdf`)).expect(404);
  });

  it('refuse a link for another file, a changed time and an old link', async () => {
    const link = signUploadPath('/uploads/contracts/a.pdf');
    await visitor().get(link.replace('a.pdf', 'b.pdf')).expect(403);
    await visitor().get(link.replace(/expires=\d+/, 'expires=99999999999')).expect(403);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() - 3 * 60 * 60 * 1000);
    const old = signUploadPath('/uploads/contracts/a.pdf');
    jest.restoreAllMocks();
    await visitor().get(old).expect(403);
  });
});
