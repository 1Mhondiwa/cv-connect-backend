// Gives visitors something to try without signing up. Everything belongs to
// @demo.example accounts, which cannot receive email and have no known
// password.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../../config/database');
const { buildPdf } = require('../../utils/simplePdf');
const {
  COMPANIES, FREELANCERS, REQUESTS, RECOMMENDATIONS, HIRES, INTERVIEWS, FEEDBACK, CONVERSATIONS, HISTORY
} = require('./data');

const DOMAIN = '@demo.example';
const DEMO_ACCOUNTS = { associate: `naledi${DOMAIN}`, freelancer: `amara${DOMAIN}` };
const DAY = 24;

const ago = (hours) => new Date(Date.now() - hours * 3_600_000);
const day = (offset) => ago(-offset * DAY).toISOString().slice(0, 10);

// Inserts one row from an object and returns it. Only used with names from this file.
const createAdd = (client) => async (table, row) => {
  const columns = Object.keys(row);
  const places = columns.map((_, index) => `$${index + 1}`);
  const { rows } = await client.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${places.join(', ')}) RETURNING *`,
    Object.values(row)
  );
  return rows[0];
};

const clear = async (client) => {
  await client.query('DELETE FROM users WHERE email LIKE $1', [`%${DOMAIN}`]);
  await client.query('DELETE FROM associate_applications WHERE email LIKE $1', [`%${DOMAIN}`]);
  await client.query(`DELETE FROM stored_files WHERE filename LIKE 'demo-%'`);
};

const createUserAdder = async (add) => {
  const password = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
  return (key, type, days) =>
    add('users', {
      email: key + DOMAIN, hashed_password: password, user_type: type, created_at: ago(days * DAY), last_login: ago((days % 9) * 5 + 1)
    });
};

const addCompanies = async (add, addUser) => {
  const companies = {};
  for (const { key, contact, company, industry, phone, address, days } of COMPANIES) {
    const user = await addUser(key, 'associate', days);
    const details = { company_name: company, industry, contact_person: contact, phone, address };
    companies[key] = await add('associates', { user_id: user.user_id, ...details, created_at: user.created_at });
    await add('associate_applications', {
      email: user.email, ...details, status: 'approved', reviewed_at: user.created_at, created_at: ago(days * DAY + 20)
    });
  }
  await add('associate_applications', {
    email: `tomas${DOMAIN}`, company_name: 'Fjord Logistics', industry: 'Logistics', contact_person: 'Tomas Berg',
    phone: '+47 555 50 104', request_reason: 'We hire freelance developers two or three times a year.', created_at: ago(20)
  });
  return companies;
};

const historyOf = (headline, years, skills) => {
  const thisYear = new Date().getFullYear();
  const start = String(thisYear - years);
  const middle = String(thisYear - Math.ceil(years / 2));
  return {
    education: [{ id: 'education-1', degree: 'BSc', field: 'Computer Science', institution: 'City University', year: start }],
    work_experience: [
      {
        id: 'job-1', title: headline, company: 'Independent', start_date: middle, end_date: 'Present',
        description: `Freelance projects with ${skills.slice(0, 2).join(' and ')}.`
      },
      {
        id: 'job-2', title: headline.replace('Senior ', ''), company: 'Northline Studio', start_date: start, end_date: middle,
        description: `Worked in a product team using ${skills.join(', ')}.`
      }
    ]
  };
};

const addCv = async (add, freelancer, skills, uploadedAt) => {
  const { first_name: first, last_name: last, headline, address, years_experience: years } = freelancer;
  const history = historyOf(headline, years, skills);
  const jobs = history.work_experience.map((job) => `${job.title}, ${job.company} (${job.start_date} to ${job.end_date})`);
  const pdf = buildPdf(`${first} ${last}`, [headline, address, '', `Skills: ${skills.join(', ')}`, '', ...jobs]);
  const filename = `demo-${first}-cv.pdf`.toLowerCase();
  await add('stored_files', { folder: 'cvs', filename, content: pdf });
  await add('cvs', {
    freelancer_id: freelancer.freelancer_id, original_filename: `${first}-${last}-cv.pdf`.toLowerCase(), stored_filename: filename,
    file_size: pdf.length, parsed_data: JSON.stringify(history), parsing_status: 'completed', upload_date: uploadedAt
  });
};

const addSkills = async (client, add, freelancer, skills) => {
  for (const [index, name] of skills.entries()) {
    const { rows: [skill] } = await client.query(
      'INSERT INTO skills (name) VALUES ($1) ON CONFLICT (LOWER(name)) DO UPDATE SET name = skills.name RETURNING skill_id',
      [name]
    );
    await add('freelancer_skills', {
      freelancer_id: freelancer.freelancer_id, skill_id: skill.skill_id,
      proficiency_level: index < 2 ? 'Expert' : 'Advanced', years_experience: Math.max(1, freelancer.years_experience - index)
    });
  }
};

const addFreelancers = async (client, add, addUser) => {
  const people = {};
  for (const [key, first, last, headline, years, rate, status, location, days, skills] of FREELANCERS) {
    const user = await addUser(key, 'freelancer', days);
    people[key] = await add('freelancers', {
      user_id: user.user_id, first_name: first, last_name: last, phone: '+1 555 0100', address: location, headline,
      summary: `${headline} with ${years} years of experience in ${skills.join(', ')}. Works with teams in any time zone.`,
      current_status: headline, years_experience: years, hourly_rate: rate, availability_status: status,
      is_approved: true, approval_date: ago(days * DAY - 12), created_at: user.created_at
    });
    await addCv(add, people[key], skills, ago(days * DAY - 2));
    await addSkills(client, add, people[key], skills);
  }
  return people;
};

const addRequests = async (add, companies, people) => {
  const requests = {};
  for (const [key, company, title, description, skills, years, location, budget, urgency, status, days] of REQUESTS) {
    requests[key] = await add('talent_requests', {
      associate_id: companies[company].associate_id, title, description, required_skills: skills, min_experience: years,
      preferred_location: location, budget_range: budget, urgency_level: urgency, status, created_at: ago(days * DAY),
      reviewed_at: status === 'pending' ? null : ago(days * DAY - 9)
    });
  }
  for (const [request, person, highlighted, note, answer] of RECOMMENDATIONS) {
    const { request_id: requestId, reviewed_at: reviewedAt } = requests[request];
    const ids = { request_id: requestId, freelancer_id: people[person].freelancer_id };
    await add('recommendations', { ...ids, admin_notes: note, is_highlighted: highlighted, created_at: reviewedAt });
    if (answer) await add('recommendation_responses', { ...ids, associate_response: answer, response_date: reviewedAt });
  }
  return requests;
};

const addHires = async (add, requests, people) => {
  for (const [request, person, rate, type, days, start, end, status, signed] of HIRES) {
    const { request_id: requestId, associate_id: associateId, title, description } = requests[request];
    const { first_name: first, last_name: last, freelancer_id: freelancerId } = people[person];
    const filename = `demo-${request}.pdf`;
    const text = [
      `Project: ${title}`, `Freelancer: ${first} ${last}`, `Rate: R${rate} (${type})`, `From ${day(start)} to ${day(end)}`, '',
      'Example document. This is not a real agreement.'
    ];
    await add('stored_files', { folder: 'contracts', filename, content: buildPdf('Contract', text) });
    if (signed) await add('stored_files', { folder: 'signed_contracts', filename, content: buildPdf('Signed contract', text) });
    await add('hires', {
      request_id: requestId, associate_id: associateId, freelancer_id: freelancerId, hire_date: ago(days * DAY),
      project_title: title, project_description: description, agreed_rate: rate, rate_type: type, start_date: day(start),
      expected_end_date: day(end), actual_end_date: status === 'completed' ? day(end) : null, status,
      contract_pdf_path: `/uploads/contracts/${filename}`,
      signed_contract_pdf_path: signed ? `/uploads/signed_contracts/${filename}` : null,
      signed_contract_uploaded_at: signed ? ago(days * DAY - 20) : null
    });
  }
};

const addInterviews = async (add, requests, people, userIdOf) => {
  const interviews = {};
  for (const [request, person, type, hours, minutes, status, note] of INTERVIEWS) {
    const { request_id: requestId, associate_id: associateId } = requests[request];
    interviews[`${request}-${person}`] = await add('interviews', {
      request_id: requestId, associate_id: associateId, freelancer_id: people[person].freelancer_id, interview_type: type,
      scheduled_date: ago(-hours), duration_minutes: minutes, status, interview_notes: note, created_at: ago(Math.max(3, 70 - hours))
    });
  }
  const companyOf = (request) => REQUESTS.find(([key]) => key === request)[1];
  for (const [request, person, by, technical, communication, fit, overall, answer, strengths, improve, detail] of FEEDBACK) {
    const interview = interviews[`${request}-${person}`];
    await add('interview_feedback', {
      interview_id: interview.interview_id, evaluator_id: userIdOf(by === 'associate' ? companyOf(request) : person), evaluator_type: by,
      technical_skills_rating: technical, communication_rating: communication, cultural_fit_rating: fit, overall_rating: overall,
      strengths, areas_for_improvement: improve, detailed_feedback: detail, recommendation: answer,
      submitted_at: new Date(interview.scheduled_date.getTime() + 2 * 3_600_000)
    });
  }
};

const addConversations = async (add, companies, people, userIdOf) => {
  for (const [company, person, messages] of CONVERSATIONS) {
    const conversation = await add('conversations', {
      associate_id: companies[company].associate_id, freelancer_id: people[person].freelancer_id, created_at: ago(messages[0][1])
    });
    for (const [index, [fromCompany, hours, content]] of messages.entries()) {
      await add('messages', {
        conversation_id: conversation.conversation_id, sender_id: userIdOf(fromCompany ? company : person), content,
        sent_at: ago(hours), read_at: index === messages.length - 1 ? null : ago(hours - 0.5)
      });
    }
  }
};

const seed = async (client) => {
  const add = createAdd(client);
  await clear(client);
  const addUser = await createUserAdder(add);
  const companies = await addCompanies(add, addUser);
  const people = await addFreelancers(client, add, addUser);
  const userIdOf = (key) => (companies[key] || people[key]).user_id;
  const requests = await addRequests(add, companies, people);
  await addHires(add, requests, people);
  await addInterviews(add, requests, people, userIdOf);
  await addConversations(add, companies, people, userIdOf);
  for (const [key, type, status, details, hours] of HISTORY) {
    await add('activities', { user_id: userIdOf(key), activity_type: type, status, details, activity_date: ago(hours) });
  }
};

// The video call is what most people come to try, so there is always one to join.
const addNextInterview = async (client) => {
  const title = REQUESTS.find(([key]) => key === INTERVIEWS[0][0])[2];
  const [, , type, hours, minutes, status, note] = INTERVIEWS[0];
  await client.query(
    `INSERT INTO interviews (request_id, associate_id, freelancer_id, interview_type, scheduled_date, duration_minutes, status, interview_notes)
     SELECT r.request_id, a.associate_id, f.freelancer_id, $4, $5, $6, $7, $8
     FROM users company
     JOIN associates a USING (user_id)
     JOIN talent_requests r ON r.associate_id = a.associate_id AND r.title = $3
     JOIN users person ON person.email = $2
     JOIN freelancers f ON f.user_id = person.user_id
     WHERE company.email = $1
     ON CONFLICT DO NOTHING`,
    [DEMO_ACCOUNTS.associate, DEMO_ACCOUNTS.freelancer, title, type, ago(-hours), minutes, status, note]
  );
};

// Visitors use the demo up: they finish the interview and hire people. So it
// starts over once nobody has opened it for a while. Until then, starting over
// would sign out whoever is still looking around.
const refreshDemo = () =>
  db.transaction(async (client) => {
    // Two visitors at the same moment share one fresh start
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('demo'))`);
    const { rowCount: isInUse } = await client.query(
      `SELECT 1 FROM users WHERE email = ANY ($1) AND last_login > NOW() - INTERVAL '30 minutes'`,
      [Object.values(DEMO_ACCOUNTS)]
    );
    if (isInUse) await addNextInterview(client);
    else await seed(client);
  });

module.exports = { refreshDemo, DEMO_ACCOUNTS };
