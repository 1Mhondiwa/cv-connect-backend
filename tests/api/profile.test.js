const db = require('../../src/config/database');
const { PNG, as, createAdmin, createCompany, createFreelancer, download, startApi, visitor } = require('../helpers/api');

startApi();

const CV = `Thandi Nkosi
Software Engineer
+27 82 000 0000

Skills
JavaScript, React, PostgreSQL

Work Experience
Software Engineer at Example Labs
January 2022 - Present
Built internal tools.

Education
BSc Computer Science, Example University
2018 - 2021
`;

let freelancer;
const me = () => as(freelancer);
const profile = async () => (await me().get('/freelancer/profile').expect(200)).body.profile;
const upload = (content, name) => me().post('/freelancer/cv/upload').attach('cv', Buffer.from(content), name);
const countFiles = async (folder) => (await db.query('SELECT 1 FROM stored_files WHERE folder = $1', [folder])).rowCount;

beforeAll(async () => {
  freelancer = await createFreelancer();
});

describe('details', () => {
  it('saves what was typed, and treats an empty field as no value', async () => {
    await me().put('/freelancer/profile').send({
      first_name: 'Thandi', last_name: 'Nkosi', headline: 'Developer', years_experience: '4', hourly_rate: '', phone: '082'
    }).expect(200);
    expect(await profile()).toMatchObject({ headline: 'Developer', years_experience: 4, hourly_rate: null });
    await me().put('/freelancer/profile').send({ first_name: '', last_name: 'Nkosi' }).expect(400);
  });

  it('changes availability', async () => {
    await me().put('/freelancer/availability').send({ availability_status: 'busy' }).expect(200);
    await me().put('/freelancer/availability').send({ availability_status: 'asleep' }).expect(400);
    expect((await profile()).availability_status).toBe('busy');
  });

  it('writes a short history', async () => {
    const { activities } = (await me().get('/freelancer/activity').expect(200)).body;
    expect(activities.map((activity) => activity.activity_type)).toEqual(['Availability Updated', 'Profile Updated']);
  });

  it('lets a company change its own details', async () => {
    const company = await createCompany();
    await as(company).put('/associate/profile').send({ industry: 'Retail', contact_person: 'Lee Adams', phone: '011' }).expect(200);
    expect((await as(company).get('/associate/profile').expect(200)).body.profile).toMatchObject({ industry: 'Retail', company_name: 'Acme' });
  });
});

describe('CV', () => {
  it('is read for a visitor without an account, and never saved', async () => {
    const read = (content, name) => visitor().post('/api/cv/read').attach('cv', Buffer.from(content), name);
    const { body: { cv } } = await read(CV, 'cv.txt').expect(200);
    expect(cv).toMatchObject({ first_name: 'Thandi', headline: 'Software Engineer', skills: expect.arrayContaining([expect.objectContaining({ name: 'React' })]) });
    expect(cv.phone).toBeUndefined();
    expect(await countFiles('cvs')).toBe(0);
    await read('%PDF-1.4 broken', 'cv.pdf').expect(400);
    await visitor().post('/api/cv/read').expect(400);
  });

  it('fills in the profile from the file', async () => {
    await upload(CV, 'Thandi CV.txt').expect(200);
    const saved = await profile();
    expect(saved).toMatchObject({ headline: 'Software Engineer', phone: '+27 82 000 0000' });
    expect(saved.skills.map((skill) => skill.skill_name)).toEqual(['JavaScript', 'PostgreSQL', 'React']);
    expect(saved.cv).toMatchObject({ original_filename: 'Thandi CV.txt', parsing_status: 'completed' });
    expect(saved.cv.parsed_data.work_experience[0]).toMatchObject({ title: 'Software Engineer', company: 'Example Labs' });
  });

  it('only opens with the signed link', async () => {
    const { cv } = await profile();
    expect((await download(`/cv/${cv.stored_filename}`).expect(200)).body.toString()).toBe(CV);
    await visitor().get(`/cv/${cv.stored_filename.split('?')[0]}`).expect(403);
  });

  it('replaces the old file instead of keeping both', async () => {
    await upload(CV, 'José.txt').expect(200);
    expect(await countFiles('cvs')).toBe(1);
    expect((await profile()).cv.original_filename).toBe('José.txt');
  });

  it('keeps a file it cannot read, and the profile stays as it was', async () => {
    const { body } = await upload('%PDF-1.4 not really', 'broken.pdf').expect(200);
    expect(body.parsing_status).toBe('failed');
    expect(await profile()).toMatchObject({ headline: 'Software Engineer', skills: expect.arrayContaining([expect.anything()]) });
  });

  it.each([
    ['a file that is not what its name says', '<html>', 'cv.pdf'],
    ['a type we do not read', 'MZ', 'cv.exe'],
    ['a file that is too large', Buffer.alloc(5 * 1024 * 1024, 'a'), 'cv.txt']
  ])('refuses %s', async (_name, content, name) => {
    await upload(content, name).expect(400);
    expect(await countFiles('cvs')).toBe(1);
  });

  it('asks for a file when there is none', async () => {
    await me().post('/freelancer/cv/upload').expect(400);
  });
});

describe('skills, jobs and education', () => {
  it('adds, changes and removes a skill, once whatever its capitals', async () => {
    const skill = { skill_name: 'Docker', proficiency_level: 'Advanced', years_experience: 3 };
    const { body } = await me().post('/freelancer/skills').send(skill).expect(201);
    await me().post('/freelancer/skills').send({ ...skill, skill_name: 'docker' }).expect(409);
    await me().post('/freelancer/skills').send({ ...skill, skill_name: 'Go', proficiency_level: 'Wizard' }).expect(400);
    const path = `/freelancer/skills/${body.freelancer_skill_id}`;
    await me().put(path).send({ proficiency_level: 'Expert', years_experience: 5 }).expect(200);
    expect((await profile()).skills).toContainEqual(expect.objectContaining({ skill_name: 'Docker', proficiency_level: 'Expert', years_experience: 5 }));
    await as(await createFreelancer()).delete(path).expect(404);
    await me().delete(path).expect(200);
    await me().put(path).send({ proficiency_level: 'Expert' }).expect(404);
  });

  it.each([
    ['work-experience', 'work_experience', { title: 'Lead', company: 'Acme' }, { title: 'Head', company: 'Acme' }],
    ['education', 'education', { degree: 'MSc', institution: 'UJ' }, { degree: 'MSc', institution: 'UCT', year: '2024' }]
  ])('adds, changes and removes %s', async (path, list, entry, changed) => {
    const { body } = await me().post(`/freelancer/${path}`).send(entry).expect(201);
    const { id } = body[list];
    await me().put(`/freelancer/${path}/${id}`).send(changed).expect(200);
    expect((await profile()).cv.parsed_data[list]).toContainEqual(expect.objectContaining({ id, ...changed }));
    await me().delete(`/freelancer/${path}/${id}`).expect(200);
    await me().delete(`/freelancer/${path}/${id}`).expect(404);
    await me().post(`/freelancer/${path}`).send({}).expect(400);
  });

  it('needs a CV before jobs can be added', async () => {
    await as(await createFreelancer()).post('/freelancer/work-experience').send({ title: 'Lead', company: 'Acme' }).expect(404);
  });
});

describe('pictures', () => {
  it.each([['freelancer', createFreelancer], ['associate', createCompany], ['admin', createAdmin]])('belong to every role: %s', async (role, create) => {
    const person = await create();
    const add = () => as(person).post(`/${role}/profile-image`).attach('image', PNG, 'me.png').expect(200);
    const first = (await add()).body.image_url;
    const image = await download(first).expect(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.body.equals(PNG)).toBe(true);

    const second = (await add()).body.image_url;
    await visitor().get(first).expect(404);
    await as(person).delete(`/${role}/profile-image`).expect(200);
    await visitor().get(second).expect(404);
  });

  it('must be pictures', async () => {
    await me().post('/freelancer/profile-image').attach('image', Buffer.from('<svg>'), 'me.png').expect(400);
  });
});
