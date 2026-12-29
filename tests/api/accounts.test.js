const db = require('../../src/config/database');
const { createToken } = require('../../src/utils/tokens');
const { PASSWORD, as, createAdmin, createCompany, createFreelancer, startApi, visitor } = require('../helpers/api');

startApi();

const post = (path, body) => visitor().post(`/api/auth/${path}`).send(body);
const signIn = (email, password = PASSWORD) => post('login', { email, password });

describe('registering', () => {
  const person = { email: 'Thandi@Example.com', password: PASSWORD, first_name: 'Thandi', last_name: 'Nkosi', phone: '0820000000' };

  it('creates a freelancer who is signed in right away', async () => {
    const { body } = await post('register', person).expect(201);
    expect(body.user).toMatchObject({ email: 'thandi@example.com', first_name: 'Thandi', user_type: 'freelancer' });
    await as(body).get('/freelancer/profile').expect(200);
  });

  it('refuses an email that is taken, whatever its capitals', async () => {
    await post('register', { ...person, email: 'THANDI@example.com' }).expect(409);
  });

  it('says what is wrong with each field', async () => {
    const { body } = await post('register', { email: 'not-an-email', password: 'weak' }).expect(400);
    expect(body.errors.map((error) => error.path)).toEqual(['email', 'password', 'first_name', 'last_name', 'phone']);
    expect(body.message).toBe(body.errors[0].msg);
  });
});

describe('signing in', () => {
  it('ignores capitals in the email and remembers the visit', async () => {
    const { body } = await signIn('THANDI@example.com').expect(200);
    expect(body.user.last_login).not.toBeNull();
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const [wrong, unknown] = await Promise.all([signIn('thandi@example.com', 'wrong'), signIn('nobody@example.com')]);
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('never returns the password hash', async () => {
    const { body } = await signIn('thandi@example.com');
    const verified = await as(body).get('/auth/verify').expect(200);
    expect(JSON.stringify([body, verified.body])).not.toMatch(/hashed_password|reset_token/);
  });

  it.each([
    ['no token', {}],
    ['a made-up token', { token: 'made.up.token' }],
    ['a token for someone who does not exist', { token: createToken(99999) }]
  ])('refuses %s', async (_name, person) => {
    await as(person).get('/auth/verify').expect(401);
  });

  it('keeps a deactivated account out, also with an old token', async () => {
    const [admin, freelancer] = [await createAdmin(), await createFreelancer({ email: 'blocked@example.com' })];
    const toggle = () => as(admin).put(`/admin/users/${freelancer.user_id}/toggle-active`).expect(200);
    expect((await toggle()).body.is_active).toBe(false);
    await signIn('blocked@example.com').expect(403);
    await as(freelancer).get('/freelancer/profile').expect(403);
    expect((await toggle()).body.is_active).toBe(true);
    await signIn('blocked@example.com').expect(200);
  });

  it('slows down password guessing', async () => {
    process.env.TEST_RATE_LIMITS = '1';
    for (let attempt = 0; attempt < 10; attempt += 1) await signIn('thandi@example.com', 'wrong').expect(401);
    await signIn('thandi@example.com', 'wrong').expect(429);
    delete process.env.TEST_RATE_LIMITS;
  });

  it('does not count a successful sign-in against the limit', async () => {
    await db.query('DELETE FROM rate_limits');
    process.env.TEST_RATE_LIMITS = '1';
    try {
      for (let attempt = 0; attempt < 9; attempt += 1) await signIn('thandi@example.com', 'wrong').expect(401);
      await signIn('thandi@example.com').expect(200);
      await new Promise((resolve) => setTimeout(resolve, 50));
      await signIn('thandi@example.com', 'wrong').expect(401);
      await signIn('thandi@example.com', 'wrong').expect(429);
    } finally {
      delete process.env.TEST_RATE_LIMITS;
      await db.query('DELETE FROM rate_limits');
    }
  });
});

describe('passwords', () => {
  it('lets someone replace theirs when they know the old one', async () => {
    const company = await createCompany({ email: 'hr@acme.example' });
    expect(company.has_changed_temp_password).toBe(false);
    const change = (oldPassword, newPassword) => as(company).post('/auth/change-password').send({ oldPassword, newPassword });
    await change('wrong', 'Changed!Pass44').expect(400);
    await change(PASSWORD, 'weak').expect(400);
    await change(PASSWORD, 'Changed!Pass44').expect(200);
    const { body } = await signIn('hr@acme.example', 'Changed!Pass44').expect(200);
    expect(body.user.has_changed_temp_password).toBe(true);
  });

  it('resets one with a link that works once, and stores only a hash of it', async () => {
    const { body } = await post('request-reset', { email: 'thandi@example.com' }).expect(200);
    const token = body.debug.reset_token;
    expect((await db.query('SELECT 1 FROM users WHERE reset_token_hash = $1', [token])).rowCount).toBe(0);
    const reset = () => post('reset-password', { token, password: 'Another!Pass43' });
    await reset().expect(200);
    await reset().expect(400);
    await signIn('thandi@example.com', 'Another!Pass43').expect(200);
  });

  it('refuses a reset link after an hour', async () => {
    const { body } = await post('request-reset', { email: 'thandi@example.com' });
    await db.query(`UPDATE users SET reset_token_expires_at = NOW() - INTERVAL '1 second' WHERE email = 'thandi@example.com'`);
    await post('reset-password', { token: body.debug.reset_token, password: PASSWORD }).expect(400);
  });

  it('does not say whether an account exists, and never shows the token in production', async () => {
    process.env.NODE_ENV = 'production';
    const known = await post('request-reset', { email: 'thandi@example.com' });
    const unknown = await post('request-reset', { email: 'nobody@example.com' });
    process.env.NODE_ENV = 'test';
    expect(known.body).toEqual(unknown.body);
    expect(known.body.debug).toBeUndefined();
  });
});

describe('staff accounts', () => {
  const admin = { email: 'boss@example.com', password: PASSWORD };
  const employee = { ...admin, email: 'staff@example.com', first_name: 'Sam', last_name: 'Dube' };

  it('need the secret key and a strong password', async () => {
    await post('create-admin', admin).expect(403);
    await post('create-admin', { ...admin, secretKey: 'wrong' }).expect(403);
    await post('create-admin', { ...admin, secretKey: 'admin-key-for-tests', password: 'weak' }).expect(400);
    await post('create-admin', { ...admin, secretKey: 'admin-key-for-tests' }).expect(201);
    await post('create-ecs-employee', { ...employee, secretKey: 'admin-key-for-tests' }).expect(403);
    await post('create-ecs-employee', { ...employee, secretKey: 'employee-key-for-tests' }).expect(201);
  });

  it('cannot be created when the server has no key', async () => {
    const key = process.env.ADMIN_SECRET_KEY;
    delete process.env.ADMIN_SECRET_KEY;
    await post('create-admin', { ...admin, email: 'other@example.com', secretKey: '' }).expect(403);
    await post('create-admin', { ...admin, email: 'other@example.com' }).expect(403);
    process.env.ADMIN_SECRET_KEY = key;
  });
});

describe('who may go where', () => {
  it.each([
    ['freelancer', ['/admin/reports', '/associate/profile', '/hiring/stats', '/associate-request/requests', '/search/freelancers']],
    ['associate', ['/admin/reports', '/freelancer/profile', '/hiring/recent-hires', '/associate-request/requests', '/search/associates']],
    ['admin', ['/freelancer/profile', '/associate/profile', '/message/conversations', '/interview']]
  ])('keeps a %s out of everything else', async (role, paths) => {
    const create = { freelancer: createFreelancer, associate: createCompany, admin: createAdmin }[role];
    const person = await create();
    for (const path of paths) expect([path, (await as(person).get(path)).status]).toEqual([path, 403]);
    for (const path of paths) expect([path, (await visitor().get(`/api${path}`)).status]).toEqual([path, 401]);
  });
});
