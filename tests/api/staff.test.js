const db = require('../../src/config/database');
const { refreshDemo } = require('../../src/services/demo');
const { as, createAdmin, createEmployee, createFreelancer, download, startApi, visitor } = require('../helpers/api');

startApi();

let admin;
beforeAll(async () => {
  process.env.DEMO_DATA = 'true';
  await refreshDemo();
  admin = await createAdmin();
});

const signInToDemo = async (role) => (await visitor().post('/api/auth/demo').send({ role }).expect(200)).body;

describe('the demo', () => {
  it('opens a company and a freelancer with something on every screen', async () => {
    const [company, freelancer] = [await signInToDemo('associate'), await signInToDemo('freelancer')];
    const lists = [
      [company, '/associate/freelancer-requests', 'requests'],
      [company, '/associate/hired-freelancers', 'hired_freelancers'],
      [company, '/interview', 'interviews'],
      [company, '/message/conversations', 'conversations'],
      [company, '/associate/activity', 'activities'],
      [freelancer, '/freelancer/hiring/history', 'hiring_history'],
      [freelancer, '/interview', 'interviews'],
      [freelancer, '/message/conversations', 'conversations'],
      [freelancer, '/freelancer/activity', 'activities']
    ];
    for (const [person, path, list] of lists) {
      const { body } = await as(person).get(path).expect(200);
      expect([path, body[list].length > 0]).toEqual([path, true]);
    }
  });

  it('has real files behind its CVs', async () => {
    const { profile } = (await as(await signInToDemo('freelancer')).get('/freelancer/profile').expect(200)).body;
    expect((await download(`/cv/${profile.cv.stored_filename}`).expect(200)).body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('never opens an admin', async () => {
    await visitor().post('/api/auth/demo').send({ role: 'admin' }).expect(404);
  });

  it('starts over for the next visitor, but never while someone is using it', async () => {
    const real = await createFreelancer();
    const count = async () => (await db.query('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM stored_files) AS files')).rows[0];
    const before = await count();
    const first = await signInToDemo('associate');
    await Promise.all([signInToDemo('associate'), signInToDemo('freelancer')]);
    await as(first).get('/associate/profile').expect(200);

    // Somebody finishes the interview: the next visitor gets a new one
    const open = async () => (await as(first).get('/interview').expect(200)).body.interviews.filter((interview) => interview.status === 'accepted');
    const [used, ...others] = await open();
    expect(others).toHaveLength(0);
    await as(first).put('/interview/status').send({ interview_id: used.interview_id, status: 'completed' }).expect(200);
    await signInToDemo('freelancer');
    const [fresh] = await open();
    expect(fresh.interview_id).not.toBe(used.interview_id);

    await db.query(`UPDATE users SET last_login = NOW() - INTERVAL '1 hour' WHERE email LIKE '%@demo.example'`);
    await signInToDemo('associate');
    await as(first).get('/associate/profile').expect(401);
    expect(await count()).toEqual(before);
    await as(real).get('/freelancer/profile').expect(200);
  });

  it('is closed unless the server turns it on', async () => {
    process.env.DEMO_DATA = 'false';
    await visitor().post('/api/auth/demo').send({ role: 'associate' }).expect(404);
    process.env.DEMO_DATA = 'true';
  });
});

describe('staff pages', () => {
  it('count what is there', async () => {
    const { stats } = (await as(admin).get('/admin/stats').expect(200)).body;
    const { data: report } = (await as(admin).get('/admin/reports').expect(200)).body;
    expect(stats.users.freelancer).toBe(report.accounts.freelancers);
    expect(report.hiring.hires).toBeGreaterThan(0);
    expect(report.system.database_ms).toBeGreaterThan(0);
  });

  it('measure every day of the chosen period, quiet ones too', async () => {
    await visitor().post('/api/visitor/track').send({ session_id: 'abc', device_type: 'mobile', page_visited: '/' }).expect(201);
    await visitor().post('/api/visitor/track').send({ session_id: 'abc', device_type: 'fridge', page_visited: '/' }).expect(400);
    const measure = async (days) => (await as(admin).get(`/admin/analytics?days=${days}`).expect(200)).body.data;
    const week = await measure(7);
    expect(week.daily).toHaveLength(7);
    expect(week.daily.at(-1).mobile_visits).toBe(1);
    expect(week.skills[0].requests).toBeGreaterThan(0);
    expect((await measure('all')).days).toBe(30);
  });

  it('list a company as soon as it exists', async () => {
    const { associates } = (await as(admin).get('/admin/associates').expect(200)).body;
    expect(associates).toContainEqual(expect.objectContaining({ email: 'naledi@demo.example' }));
  });

  it('approve a freelancer, filter by it, and keep notes private', async () => {
    const [staff, freelancer] = [await createEmployee(), await createFreelancer()];
    const id = freelancer.freelancer_id;
    const listPending = async () => (await as(staff).get('/admin/freelancers?approval_status=pending').expect(200)).body.freelancers.map((item) => item.freelancer_id);
    expect(await listPending()).toContain(id);
    await as(staff).put(`/admin/freelancers/${id}/approve`).expect(200);
    expect(await listPending()).not.toContain(id);

    await as(staff).put(`/admin/freelancers/${id}/notes`).send({ notes: 'Call back in May' }).expect(200);
    expect((await as(staff).get(`/admin/freelancers/${id}/profile`).expect(200)).body.freelancer.admin_notes).toBe('Call back in May');
    const company = await signInToDemo('associate');
    const seen = [await as(freelancer).get('/freelancer/profile').expect(200), await as(company).get(`/search/freelancers/${id}`).expect(200)];
    expect(JSON.stringify(seen.map((response) => response.body))).not.toContain('admin_notes');
  });

  it('answer 404 for people who do not exist', async () => {
    await as(admin).get('/admin/freelancers/99999/profile').expect(404);
    await as(admin).put('/admin/freelancers/99999/approve').expect(404);
    await as(admin).put('/admin/freelancers/99999/notes').send({ notes: 'x' }).expect(404);
    await as(admin).put('/admin/users/99999/toggle-active').expect(404);
  });
});

describe('search', () => {
  const find = async (query) =>
    (await as(await signInToDemo('associate')).get(`/search/freelancers?${new URLSearchParams(query)}`).expect(200)).body;

  it('filters by words, place, skills and experience', async () => {
    const all = await find({});
    const [someone] = all.freelancers;
    const skill = someone.skills[0].skill_name;
    expect((await find({ keyword: someone.last_name })).freelancers.map((item) => item.last_name)).toContain(someone.last_name);
    for (const freelancer of (await find({ skills: `${skill}, nothing` })).freelancers) {
      expect(freelancer.skills.some((item) => item.skill_name.includes(skill))).toBe(true);
    }
    for (const freelancer of (await find({ min_experience: 5, max_experience: 7 })).freelancers) {
      expect([5, 6, 7]).toContain(freelancer.years_experience);
    }
    expect((await find({ location: 'Atlantis' })).freelancers).toEqual([]);
  });

  it('splits long lists into pages', async () => {
    const { freelancers, pagination } = await find({ limit: 2, page: 2 });
    expect(freelancers).toHaveLength(2);
    expect(pagination).toMatchObject({ page: 2, limit: 2, total_pages: Math.ceil(pagination.total / 2) });
  });

  it('lists the skills to choose from', async () => {
    const { skills } = (await as(await signInToDemo('associate')).get('/search/skills').expect(200)).body;
    expect(skills.length).toBeGreaterThan(5);
  });

  it('lets a freelancer find companies, without their private details', async () => {
    const { associates } = (await as(await signInToDemo('freelancer')).get('/search/associates?industry=health').expect(200)).body;
    expect(associates).toHaveLength(1);
    expect(Object.keys(associates[0])).not.toEqual(expect.arrayContaining(['email', 'phone']));
  });
});
