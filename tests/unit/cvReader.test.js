const { readCv } = require('../../src/services/cvReader');
const { yearsWorked } = require('../../src/services/cvReader/dates');
const { buildPdf } = require('../../src/utils/simplePdf');

const read = (text, filename = 'cv.txt') => readCv(Buffer.from(text), filename);

const DEVELOPER = `LIAM VAN WYK
Mobile App Developer | Cape Town, South Africa
liam@mail.example | 082 555 1234 | linkedin.com/in/liamvw | github.com/liamvw

PROFILE
Mobile developer with 6+ years of professional experience.
I care about details.

EXPERIENCE
Acme Mobile      Jan 2020 – Present
Senior Mobile Developer      Cape Town
• Built the app with React Native.
• Led a team of 3 from 2021 - 2022.
Beta Studios      03/2017 – 12/2019
Junior Developer
• Fixed bugs.

EDUCATION
University of Cape Town      2013 – 2016
Bachelor of Science in Computer Science
Rondebosch High School
National Senior Certificate, 2012

TECHNICAL SKILLS
Languages: TypeScript, Kotlin
Tools: Git, Figma (Advanced, 4 years), CI/CD

LANGUAGES
English, Afrikaans`;

const NURSE = `Name: Maria de la Cruz
Address: 12 Main Road, Durban, 4001
Phone: +34 612 345 678

About me
Patient-focused nurse.

Employment History
2018 - 2023
Registered Nurse
City Hospital
Cared for patients.

2015 to 2018
Staff Nurse, Lakeside Clinic
Ward work.

Qualifications
Diploma in Nursing - Nursing College of Durban (2014)

Key Skills
- Patient care
- First aid`;

const job = (title, company, start_date, end_date, description) => ({ title, company, start_date, end_date, description });
const degree = (name, field, institution, year) => ({ degree: name, field, institution, year });

it('reads who it is and how to reach them', async () => {
  expect(await read(DEVELOPER)).toMatchObject({
    first_name: 'Liam', last_name: 'van Wyk', headline: 'Mobile App Developer', address: 'Cape Town, South Africa',
    email: 'liam@mail.example', phone: '082 555 1234', years_experience: 6,
    linkedin_url: 'https://linkedin.com/in/liamvw', github_url: 'https://github.com/liamvw',
    summary: 'Mobile developer with 6+ years of professional experience. I care about details.'
  });
  expect(await read(NURSE)).toMatchObject({
    first_name: 'Maria', last_name: 'de la Cruz', headline: 'Registered Nurse', address: '12 Main Road, Durban, 4001', email: null, years_experience: 8
  });
});

it('reads jobs with the company above, below or beside the title', async () => {
  expect((await read(DEVELOPER)).work_experience).toEqual([
    job('Senior Mobile Developer', 'Acme Mobile', 'Jan 2020', 'Present', '• Built the app with React Native.\n• Led a team of 3 from 2021 - 2022.'),
    job('Junior Developer', 'Beta Studios', '03/2017', '12/2019', '• Fixed bugs.')
  ]);
  expect((await read(NURSE)).work_experience).toEqual([
    job('Registered Nurse', 'City Hospital', '2018', '2023', 'Cared for patients.'),
    job('Staff Nurse', 'Lakeside Clinic', '2015', '2018', 'Ward work.')
  ]);
  expect((await read('Experience\nData Analyst | Zahlen GmbH | Sept 2018 – May 2021\nDashboards.')).work_experience).toEqual([
    job('Data Analyst', 'Zahlen GmbH', 'Sept 2018', 'May 2021', 'Dashboards.')
  ]);
});

it('reads education', async () => {
  expect((await read(DEVELOPER)).education).toEqual([
    degree('Bachelor of Science', 'Computer Science', 'University of Cape Town', '2016'),
    degree('National Senior Certificate', '', 'Rondebosch High School', '2012')
  ]);
  expect((await read(NURSE)).education).toEqual([degree('Diploma', 'Nursing', 'Nursing College of Durban', '2014')]);
});

it('reads skills with their level, and leaves spoken languages out', async () => {
  const { skills } = await read(DEVELOPER);
  expect(skills.map((skill) => skill.name)).toEqual(['TypeScript', 'Kotlin', 'Git', 'Figma', 'CI/CD']);
  expect(skills[3]).toEqual({ name: 'Figma', proficiency: 'Advanced', years_experience: 4 });
});

it('finds well-known skills when a CV does not list any', async () => {
  const { skills } = await read('Noah Fischer\nI build models with Python and AWS, and write about Going places.');
  expect(skills.map((skill) => skill.name)).toEqual(['Python', 'AWS']);
});

it('leaves out what is not there', async () => {
  expect(await read('Hello there')).toEqual({
    first_name: null, last_name: null, email: null, phone: null, linkedin_url: null, github_url: null, address: null,
    headline: null, summary: null, years_experience: null, skills: [], work_experience: [], education: []
  });
});

it('reads a PDF', async () => {
  const pdf = buildPdf('Thandi Nkosi', ['Software Engineer', 'thandi@example.com', '', 'Skills', 'React, Node.js']);
  const cv = await readCv(pdf, 'cv.PDF');
  expect(cv).toMatchObject({ first_name: 'Thandi', last_name: 'Nkosi', email: 'thandi@example.com', headline: 'Software Engineer' });
  expect(cv.skills.map((skill) => skill.name)).toEqual(['React', 'Node.js']);
});

it('refuses a file without text', async () => {
  await expect(read(' \n ')).rejects.toThrow('no text');
});

it('counts jobs held at the same time once', () => {
  const now = new Date(2026, 0, 1);
  expect(yearsWorked([
    { start_date: '2020', end_date: '2022' }, { start_date: '2021', end_date: '2023' }, { start_date: 'Jan 2025', end_date: 'Present' }
  ], now)).toBe(4);
});
