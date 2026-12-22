// Reads a CV into the parts a profile needs. It only reports what it finds:
// anything missing stays null or empty, and the freelancer checks the rest.
const { readLines } = require('./text');
const { splitSections } = require('./sections');
const { readPerson } = require('./person');
const { readSkills } = require('./skills');
const { readJobs } = require('./jobs');
const { readEducation } = require('./education');
const { yearsWorked } = require('./dates');

const SAYS_YEARS = /\b(\d{1,2})\+?\s*years?(?:['’]?\s+of)?(?:\s+[\w-]+){0,3}\s+experience/i;

const readYears = (lines, jobs) => {
  const stated = Number(SAYS_YEARS.exec(lines.join(' '))?.[1]);
  if (stated) return stated;
  return jobs.length > 0 ? yearsWorked(jobs) : null;
};

const readCv = async (content, filename) => {
  const lines = await readLines(content, filename);
  const sections = splitSections(lines);
  const person = readPerson(sections);
  const jobs = readJobs(sections.experience);
  return {
    ...person,
    headline: person.headline || jobs[0]?.title || null,
    summary: sections.summary.join(' ').slice(0, 2000) || null,
    years_experience: readYears(lines, jobs),
    skills: readSkills(sections.skills, lines),
    work_experience: jobs,
    education: readEducation(sections.education)
  };
};

module.exports = { readCv };
