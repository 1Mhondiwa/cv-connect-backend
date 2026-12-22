// An invented marketplace. Nobody in it exists.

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

// [who, what, status, in words, hours ago]
const HISTORY = [
  ['amara', 'CV Uploaded', 'Completed', 'Uploaded amara-okafor-cv.pdf', 1900],
  ['amara', 'freelancer_hired', 'Completed', 'Hired by Solstice Health for Patient booking portal', 408],
  ['amara', 'interview_invitation_response', 'accepted', 'Accepted the interview for Rebuild our checkout flow', 2],
  ['naledi', 'freelancer_hired', 'Completed', 'Hired Liam van Wyk for Customer loyalty mobile app', 1200],
  ['naledi', 'Freelancer Request Submitted', 'pending', 'Submitted freelancer request: Weekly sales reporting pipeline', 24],
  ['naledi', 'interview_scheduled', 'scheduled', 'Scheduled a video interview with Amara Okafor', 3],
];

module.exports = { COMPANIES, FREELANCERS, REQUESTS, RECOMMENDATIONS, HIRES, INTERVIEWS, FEEDBACK, CONVERSATIONS, HISTORY };
