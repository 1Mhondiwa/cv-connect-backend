const { BULLET } = require('./text');

const LEVELS = [
  [/\b(expert|proficient|fluent|native)\b/i, 'Expert'],
  [/\b(advanced|strong|very good)\b/i, 'Advanced'],
  [/\b(intermediate|good|working knowledge)\b/i, 'Intermediate'],
  [/\b(beginner|basic|elementary|familiar)\b/i, 'Beginner']
];
const YEARS = /(\d{1,2})\+?\s*(?:years?|yrs?)/i;
const MOST = 40;

// Looked for in the whole text when a CV has no list of skills
const WELL_KNOWN = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C#', 'C++', 'PHP', 'Ruby', 'Go', 'Rust', 'Swift', 'Kotlin', 'SQL', 'HTML', 'CSS',
  'React', 'React Native', 'Angular', 'Vue.js', 'Next.js', 'Node.js', 'Express.js', 'Django', 'Flask', 'Spring', 'Laravel', '.NET',
  'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Firebase', 'GraphQL', 'Git', 'Docker', 'Kubernetes', 'Terraform', 'AWS', 'Azure',
  'Google Cloud', 'Linux', 'Figma', 'Photoshop', 'Excel', 'Power BI', 'SAP', 'Machine Learning', 'Data Analysis', 'Project Management',
  'Customer Service', 'Digital Marketing', 'SEO', 'Accounting', 'Quality Assurance'
];

// 'React (Advanced, 4 years)' -> its name, level and years
const readSkill = (text) => {
  const [, name, note = ''] = /^(.+?)(?:\s*[(:–—]\s*(.*?)\)?|\s+-\s+(.*))?$/.exec(text) || [];
  return {
    name: name?.trim(),
    proficiency: LEVELS.find(([pattern]) => pattern.test(note))?.[1] || 'Intermediate',
    years_experience: Number(YEARS.exec(note)?.[1] || 0)
  };
};

const looksLikeSkill = ({ name }) => Boolean(name) && name.length <= 40 && name.split(' ').length <= 4 && !name.endsWith('.') && /\p{L}/u.test(name);

// Commas inside brackets belong to the skill in front of them.
const splitList = (line) => line.split(/[,;|•](?![^(]*\))/).map((item) => item.trim()).filter(Boolean);

// 'Databases: PostgreSQL, Redis' is a label with a list, not a skill.
const withoutLabel = (line) => line.replace(/^[^:,(]{2,40}:\s*/, '');

const escape = (text) => text.replace(/[.+*?^${}()|[\]\\]/g, '\\$&');

const findWellKnown = (lines) => {
  const text = lines.join(' ');
  return WELL_KNOWN.filter((name) => new RegExp(`(?<![\\w.+#])${escape(name)}(?![\\w+#])`).test(text)).map(readSkill);
};

const readSkills = (section, allLines) => {
  const listed = section.flatMap((line) => splitList(withoutLabel(line.replace(BULLET, '').trim()))).map(readSkill).filter(looksLikeSkill);
  const byName = new Map(listed.map((skill) => [skill.name.toLowerCase(), skill]));
  return byName.size > 0 ? [...byName.values()].slice(0, MOST) : findWellKnown(allLines);
};

module.exports = { readSkills };
