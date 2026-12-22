// services/demoData.js
// A small invented marketplace, so visitors can try the app without signing up.
// Everything belongs to @demo.example accounts, which cannot receive email and
// have no known password. It is rebuilt whenever the server starts.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { pool } = require('../config/database');
const { buildPdf } = require('../utils/simplePdf');

const DOMAIN = '@demo.example';
const DEMO_ACCOUNTS = { associate: `naledi${DOMAIN}`, freelancer: `amara${DOMAIN}` };

const COMPANIES = [
  { key: 'naledi', contact: 'Naledi Khumalo', company: 'Brightwave Digital', industry: 'Technology', phone: '+27 10 555 0101', address: 'Cape Town, South Africa', days: 84 },
  { key: 'oliver', contact: 'Oliver Bennett', company: 'Harbour & Pine', industry: 'Retail', phone: '+44 20 7946 0102', address: 'London, United Kingdom', days: 61 },
  { key: 'mei', contact: 'Mei Tanaka', company: 'Solstice Health', industry: 'Healthcare', phone: '+65 5550 0103', address: 'Singapore', days: 38 },
];

// [key, first, last, headline, years, rate, status, location, joined days ago, skills]
const FREELANCERS = [
  ['amara', 'Amara', 'Okafor', 'Senior Full-Stack Developer', 8, 650, 'available', 'Lagos, Nigeria', 82, ['React', 'Node.js', 'PostgreSQL', 'TypeScript']],
  ['liam', 'Liam', 'van Wyk', 'Mobile App Developer', 6, 580, 'available', 'Cape Town, South Africa', 77, ['React Native', 'TypeScript', 'Firebase']],
  ['sofia', 'Sofia', 'Marino', 'Product Designer', 7, 600, 'available', 'Milan, Italy', 70, ['Figma', 'User Research', 'Design Systems']],
  ['arjun', 'Arjun', 'Mehta', 'Data Engineer', 9, 720, 'busy', 'Bengaluru, India', 64, ['Python', 'PostgreSQL', 'Airflow', 'AWS']],
  ['chloe', 'Chloe', 'Dubois', 'Frontend Developer', 4, 480, 'available', 'Lyon, France', 55, ['React', 'TypeScript', 'Accessibility']],
  ['kwame', 'Kwame', 'Boateng', 'DevOps Engineer', 7, 690, 'available', 'Accra, Ghana', 47, ['AWS', 'Docker', 'Kubernetes', 'Terraform']],
  ['hana', 'Hana', 'Kim', 'Backend Developer', 5, 560, 'available', 'Seoul, South Korea', 33, ['Node.js', 'PostgreSQL', 'Redis']],
  ['diego', 'Diego', 'Ramos', 'QA Automation Engineer', 5, 450, 'unavailable', 'Bogotá, Colombia', 26, ['Playwright', 'TypeScript', 'CI/CD']],
  ['zanele', 'Zanele', 'Dlamini', 'Full-Stack Developer', 3, 420, 'available', 'Durban, South Africa', 15, ['React', 'Node.js', 'MongoDB']],
  ['noah', 'Noah', 'Fischer', 'Machine Learning Engineer', 6, 780, 'available', 'Berlin, Germany', 6, ['Python', 'PyTorch', 'AWS']],
];

// [key, company, title, description, skills, years, location, budget, urgency, status, days ago]
const REQUESTS = [
  ['checkout', 'naledi', 'Rebuild our checkout flow', 'Our mobile checkout loses customers at the payment step. We need someone to redesign and rebuild it in React with proper tests.', ['React', 'TypeScript', 'Node.js'], 5, 'Remote', 'R75,000 - R150,000', 'high', 'provided', 12],
  ['app', 'naledi', 'Customer loyalty mobile app', 'An iOS and Android app where customers collect and spend points in store.', ['React Native', 'Firebase'], 4, 'Remote', 'R150,000 - R375,000', 'normal', 'completed', 58],
  ['brand', 'naledi', 'Design system for our web products', 'One consistent component library in Figma for three products.', ['Figma', 'Design Systems'], 5, 'Remote', 'R15,000 - R75,000', 'normal', 'completed', 76],
  ['reports', 'naledi', 'Weekly sales reporting pipeline', 'Bring sales data from two stores into one PostgreSQL report every Monday.', ['Python', 'PostgreSQL'], 3, 'Any', 'R15,000 - R75,000', 'low', 'pending', 1],
  ['stock', 'oliver', 'Stock levels across eight shops', 'Live stock levels for every shop on our website and in the back office.', ['Node.js', 'PostgreSQL', 'React'], 4, 'Remote', 'R75,000 - R150,000', 'urgent', 'completed', 41],
  ['cloud', 'oliver', 'Move our servers to AWS', 'Move three services to AWS with automatic deployments and backups.', ['AWS', 'Docker', 'Terraform'], 6, 'Remote', 'R75,000 - R150,000', 'high', 'pending', 2],
  ['portal', 'mei', 'Patient booking portal', 'Patients book, move and cancel appointments online. Must be accessible.', ['React', 'Accessibility', 'Node.js'], 4, 'Remote', 'R150,000 - R375,000', 'high', 'completed', 24],
];

// [request, freelancer, highlighted, note, the company's answer]
const RECOMMENDATIONS = [
  ['checkout', 'amara', true, 'Rebuilt two checkouts in the last three years, both with full test coverage.', 'interested'],
  ['checkout', 'chloe', false, 'Strong on accessibility and front-end detail.', null],
  ['checkout', 'zanele', false, 'Earlier in their career, very good value for this scope.', null],
  ['app', 'liam', true, 'Has published six apps in both stores.', 'hired'],
  ['app', 'amara', false, 'Can also cover the server side.', 'not_interested'],
  ['brand', 'sofia', true, 'Built design systems for two product teams.', 'hired'],
  ['stock', 'hana', true, 'Specialises in real-time inventory systems.', 'hired'],
  ['portal', 'amara', true, 'Healthcare and accessibility experience.', 'hired'],
];

// [request, freelancer, rate, type, hired days ago, start, end (days from today), status, signed]
const HIRES = [
  ['brand', 'sofia', 600, 'hourly', 70, -68, -20, 'completed', true],
  ['app', 'liam', 185000, 'fixed', 50, -48, 30, 'active', true],
  ['stock', 'hana', 560, 'hourly', 33, -30, 24, 'active', false],
  ['portal', 'amara', 650, 'hourly', 17, -14, 14, 'active', false],
];

// [request, freelancer, type, hours from now, minutes, status, note]
const INTERVIEWS = [
  ['checkout', 'amara', 'video', 1, 45, 'accepted', 'Please have one checkout you built ready to show.'],
  ['portal', 'amara', 'video', -456, 45, 'completed', 'A walk through the booking flow.'],
  ['app', 'liam', 'video', -1250, 60, 'completed', 'Bring your published apps.'],
  ['stock', 'hana', 'video', -840, 45, 'completed', 'We will talk about live stock updates.'],
];

// [request, freelancer, by, technical, communication, fit, overall, answer, strengths, improve, detail]
const FEEDBACK = [
  ['portal', 'amara', 'associate', 5, 5, 4, 5, 'hire', 'Clear about trade-offs, and asked about patients before asking about code.', 'Could share timelines earlier.', 'Amara explained a complex booking flow so that our whole team understood it.'],
  ['portal', 'amara', 'freelancer', 5, 5, 5, 5, 'hire', 'Well prepared, with a real problem to discuss.', '', 'A friendly, focused interview.'],
  ['app', 'liam', 'associate', 5, 4, 5, 5, 'hire', 'Showed working apps instead of slides.', 'More detail on testing.', 'Very practical. Ready to start immediately.'],
  ['stock', 'hana', 'associate', 5, 4, 4, 4, 'hire', 'Deep database knowledge.', 'Speak up a little more.', 'Solved our stock problem on the whiteboard.'],
];

// [company, freelancer, [[from company?, hours ago, text], ...]] - the last one is unread
const CONVERSATIONS = [
  ['naledi', 'amara', [
    [true, 52, 'Hi Amara, your work on checkouts looks like exactly what we need. Are you free for a call this week?'],
    [false, 50, 'Hi Naledi, thank you! Yes, any afternoon works. Could you share where customers drop off today?'],
    [true, 28, 'Mostly at the payment step on phones. I will send the numbers before we talk.'],
    [false, 26, 'Perfect. I will bring two examples of payment steps I rebuilt.'],
    [true, 3, 'Great. I have scheduled the interview, see you there!'],
  ]],
  ['naledi', 'liam', [
    [false, 30, 'The points screen is ready to test. The build is in your inbox.'],
    [true, 27, 'It looks great. Can the balance be a little bigger?'],
    [false, 2, 'Done, it is in the new build.'],
  ]],
  ['mei', 'amara', [
    [false, 100, 'The booking calendar now works with a keyboard only.'],
    [true, 97, 'Wonderful, our testers noticed straight away.'],
  ]],
  ['oliver', 'hana', [[true, 80, 'Could we add the warehouse as a ninth location?'], [false, 78, 'Yes, that is a small change. I will do it tomorrow.']]],
];

const HISTORY = [
  ['amara', 'freelancer', 'CV Uploaded', 'Completed', 'Uploaded amara-okafor-cv.pdf', 1900],
  ['amara', 'freelancer', 'freelancer_hired', 'Completed', 'Hired by Solstice Health for Patient booking portal', 408],
  ['amara', 'freelancer', 'interview_invitation_response', 'accepted', 'Accepted the interview for Rebuild our checkout flow', 2],
  ['naledi', 'associate', 'freelancer_hired', 'Completed', 'Hired Liam van Wyk for Customer loyalty mobile app', 1200],
  ['naledi', 'associate', 'Freelancer Request Submitted', 'pending', 'Submitted freelancer request: Weekly sales reporting pipeline', 24],
  ['naledi', 'associate', 'interview_scheduled', 'scheduled', 'Scheduled a video interview with Amara Okafor', 3],
];

const ago = (hours) => new Date(Date.now() - hours * 3600000);
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const cvDataOf = ([, first, last, headline, years, , , location, , skills]) => ({
  personal_info: { name: `${first} ${last}`, location },
  skills,
  education: [{ id: 'edu_1', degree: 'BSc', field: 'Computer Science', institution: 'City University', year: String(new Date().getFullYear() - years) }],
  work_experience: [
    { id: 'work_1', title: headline, company: 'Independent', start_date: String(new Date().getFullYear() - Math.ceil(years / 2)), end_date: 'Present', description: `Freelance projects with ${skills.slice(0, 2).join(' and ')}.` },
    { id: 'work_2', title: headline.replace('Senior ', ''), company: 'Northline Studio', start_date: String(new Date().getFullYear() - years), end_date: String(new Date().getFullYear() - Math.ceil(years / 2)), description: `Worked in a product team using ${skills.join(', ')}.` },
  ],
});

const seedDemo = async () => {
  const client = await pool.connect();
  // Inserts one row from an object and returns it
  const add = async (table, row) => {
    const names = Object.keys(row);
    const result = await client.query(
      `INSERT INTO "${table}" (${names.join(', ')}) VALUES (${names.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING *`,
      Object.values(row)
    );
    return result.rows[0];
  };
  const addFile = (folder, filename, content) => add('Stored_File', { folder, filename, content });

  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM "User" WHERE email LIKE $1', [`%${DOMAIN}`]);
    await client.query('DELETE FROM "Associate_Request" WHERE email LIKE $1', [`%${DOMAIN}`]);
    await client.query('DELETE FROM "Stored_File" WHERE filename LIKE $1', ['demo-%']);

    const password = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    const addUser = (key, type, days) => add('User', {
      email: key + DOMAIN, hashed_password: password, user_type: type, is_verified: true,
      has_changed_temp_password: true, created_at: ago(days * 24), last_login: ago(days % 9 * 5)
    });

    const companies = {};
    for (const item of COMPANIES) {
      const user = await addUser(item.key, 'associate', item.days);
      companies[item.key] = await add('Associate', {
        user_id: user.user_id, company_name: item.company, industry: item.industry, contact_person: item.contact,
        phone: item.phone, address: item.address, verified: true, created_at: user.created_at
      });
      await add('Associate_Request', {
        email: user.email, company_name: item.company, industry: item.industry, contact_person: item.contact,
        phone: item.phone, status: 'approved', reviewed_at: user.created_at, created_at: ago(item.days * 24 + 20)
      });
    }
    await add('Associate_Request', {
      email: `tomas${DOMAIN}`, company_name: 'Fjord Logistics', industry: 'Logistics', contact_person: 'Tomas Berg',
      phone: '+47 555 50 104', request_reason: 'We hire freelance developers two or three times a year.', created_at: ago(20)
    });

    const people = {};
    for (const item of FREELANCERS) {
      const [key, first, last, headline, years, rate, status, location, days, skills] = item;
      const user = await addUser(key, 'freelancer', days);
      const freelancer = await add('Freelancer', {
        user_id: user.user_id, first_name: first, last_name: last, phone: '+1 555 0100', address: location, headline,
        summary: `${headline} with ${years} years of experience in ${skills.join(', ')}. Works with teams in any time zone.`,
        current_status: headline, years_experience: years, hourly_rate: rate, availability_status: status,
        is_available: status === 'available', is_approved: true, approval_date: ago(days * 24 - 12),
        admin_rating: years > 5 ? 5 : 4, created_at: user.created_at
      });
      people[key] = freelancer;

      const filename = `demo-${key}-cv.pdf`;
      const parsed = cvDataOf(item);
      const pdf = buildPdf(`${first} ${last}`, [headline, location, '', `Skills: ${skills.join(', ')}`, '', ...parsed.work_experience.map((job) => `${job.title}, ${job.company} (${job.start_date} to ${job.end_date})`)]);
      await addFile('cvs', filename, pdf);
      await add('CV', {
        freelancer_id: freelancer.freelancer_id, original_filename: `${first}-${last}-cv.pdf`.toLowerCase(), stored_filename: filename,
        file_type: 'application/pdf', file_size: pdf.length, parsed_data: JSON.stringify(parsed), parsing_status: 'completed',
        is_approved: true, upload_date: ago(days * 24 - 2)
      });
      for (const [index, name] of skills.entries()) {
        const found = await client.query(
          'SELECT skill_id FROM "Skill" WHERE LOWER(name) = LOWER($1)', [name]
        );
        const skill = found.rows[0] || await add('Skill', { name });
        await add('Freelancer_Skill', {
          freelancer_id: freelancer.freelancer_id, skill_id: skill.skill_id,
          proficiency_level: index < 2 ? 'Expert' : 'Advanced', years_experience: Math.max(1, years - index)
        });
      }
    }

    const requests = {};
    for (const [key, company, title, description, skills, years, location, budget, urgency, status, days] of REQUESTS) {
      requests[key] = await add('Associate_Freelancer_Request', {
        associate_id: companies[company].associate_id, title, description, required_skills: skills, min_experience: years,
        preferred_location: location, budget_range: budget, urgency_level: urgency, status, created_at: ago(days * 24),
        reviewed_at: status === 'pending' ? null : ago(days * 24 - 9)
      });
    }
    for (const [request, person, highlighted, note, answer] of RECOMMENDATIONS) {
      const { request_id: requestId, reviewed_at: reviewedAt } = requests[request];
      const freelancerId = people[person].freelancer_id;
      await add('Freelancer_Recommendation', { request_id: requestId, freelancer_id: freelancerId, admin_notes: note, is_highlighted: highlighted, created_at: reviewedAt });
      if (answer) await add('Request_Response', { request_id: requestId, freelancer_id: freelancerId, associate_response: answer, response_date: new Date(reviewedAt.getTime() + 7200000) });
    }

    for (const [request, person, rate, type, days, start, end, status, signed] of HIRES) {
      const { request_id: requestId, associate_id: associateId, title, description } = requests[request];
      const { first_name: first, last_name: last, freelancer_id: freelancerId } = people[person];
      const file = `demo-${request}.pdf`;
      const text = [`Project: ${title}`, `Freelancer: ${first} ${last}`, `Rate: R${rate} (${type})`, `From ${day(start)} to ${day(end)}`, '', 'Example document. This is not a real agreement.'];
      await addFile('contracts', file, buildPdf('Contract', text));
      if (signed) await addFile('signed_contracts', file, buildPdf('Signed contract', text));
      await add('Freelancer_Hire', {
        request_id: requestId, associate_id: associateId, freelancer_id: freelancerId, hire_date: ago(days * 24), created_at: ago(days * 24),
        project_title: title, project_description: description, agreed_rate: rate, rate_type: type, start_date: day(start),
        expected_end_date: day(end), actual_end_date: status === 'completed' ? day(end) : null, status,
        contract_pdf_path: `/uploads/contracts/${file}`,
        signed_contract_pdf_path: signed ? `/uploads/signed_contracts/${file}` : null,
        signed_contract_uploaded_at: signed ? ago(days * 24 - 20) : null
      });
    }

    const interviews = {};
    for (const [request, person, type, hours, minutes, status, note] of INTERVIEWS) {
      const { request_id: requestId, associate_id: associateId } = requests[request];
      interviews[`${request}-${person}`] = await add('Interview', {
        request_id: requestId, associate_id: associateId, freelancer_id: people[person].freelancer_id, interview_type: type,
        scheduled_date: ago(-hours), duration_minutes: minutes, status, interview_notes: note, created_at: ago(Math.max(3, 70 - hours))
      });
    }
    const userIdOf = (key) => (companies[key] || people[key]).user_id;
    const companyOf = (request) => REQUESTS.find(([key]) => key === request)[1];
    for (const [request, person, by, technical, communication, fit, overall, answer, strengths, improve, detail] of FEEDBACK) {
      const interview = interviews[`${request}-${person}`];
      await add('Interview_Feedback', {
        interview_id: interview.interview_id, evaluator_id: userIdOf(by === 'associate' ? companyOf(request) : person), evaluator_type: by,
        technical_skills_rating: technical, communication_rating: communication, cultural_fit_rating: fit, overall_rating: overall,
        strengths, areas_for_improvement: improve, recommendation: answer, detailed_feedback: detail,
        submitted_at: new Date(interview.scheduled_date.getTime() + 7200000)
      });
    }

    for (const [company, person, messages] of CONVERSATIONS) {
      const conversation = await add('Conversation', {
        associate_id: companies[company].associate_id, freelancer_id: people[person].freelancer_id,
        created_at: ago(messages[0][1]), updated_at: ago(messages.at(-1)[1])
      });
      for (const [index, [fromCompany, hours, content]] of messages.entries()) {
        await add('Message', {
          conversation_id: conversation.conversation_id, sender_id: userIdOf(fromCompany ? company : person), content,
          sent_at: ago(hours), is_delivered: true, read_at: index === messages.length - 1 ? null : ago(hours - 0.5)
        });
      }
    }
    for (const [key, role, type, status, details, hours] of HISTORY) {
      await add('Activity', { user_id: userIdOf(key), role, activity_type: type, status, details, activity_date: ago(hours) });
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { seedDemo, DEMO_ACCOUNTS };
