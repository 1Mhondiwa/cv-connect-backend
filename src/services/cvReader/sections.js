// Splits a CV at its headings: "Work Experience", "Skills:", "EDUCATION" …
const { BULLET } = require('./text');

const HEADINGS = {
  summary: /^((professional|career|personal|executive)\s+)?(summary|profile|objective|overview|statement)$|^about( me)?$/i,
  experience: /^((work|professional|employment|career|job|relevant|industry)\s+)*(experience|history|background)$|^employment$/i,
  education: /^(education|academics?|qualifications)$|^(education|academic|educational)\s+(background|history|qualifications|record|(and|&)\s+\S+)$/i,
  skills: /^((technical|key|core|professional|soft|hard|it|computer)\s+)*(skills|skill set|competencies|competences|technologies|expertise|tools|proficiencies)(\s+(and|&)\s+\S+)?$/i,
  other: /^((personal|key|selected|notable|side)\s+)?(projects|achievements|accomplishments|awards|honou?rs|certifications?|certificates|courses|licen[cs]es|languages|references|referees|contact|details|information|interests|hobbies|publications|volunteering|volunteer experience|activities)(\s+(and|&|details|information)(\s+\S+)?)?$/i
};

const sectionNamed = (text) => Object.keys(HEADINGS).find((name) => HEADINGS[name].test(text.trim()));

// Reads one line as a heading, with anything that follows it after a colon.
const readHeading = (line) => {
  if (line.startsWith(BULLET)) return null;
  const [title, ...rest] = line.split(':');
  const name = sectionNamed(title);
  return name && { name, rest: rest.join(':').trim() };
};

// Everything before the first heading is `top`: the name and how to reach them.
const splitSections = (lines) => {
  const sections = { top: [], summary: [], experience: [], education: [], skills: [], other: [] };
  let current = 'top';
  for (const line of lines) {
    const found = readHeading(line);
    // Inside the skills, 'Languages: Python, Go' is one more list of skills
    const heading = current === 'skills' && found?.rest ? null : found;
    if (heading) current = heading.name;
    const content = heading ? heading.rest : line;
    if (content) sections[current].push(content);
  }
  return sections;
};

module.exports = { splitSections };
