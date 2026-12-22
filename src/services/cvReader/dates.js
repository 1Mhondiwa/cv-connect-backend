const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const POINT = `(?:(?:${MONTH},?\\s+|\\d{1,2}[/.])?(?:19|20)\\d{2})`;
const NOW = '(?:present|current|currently|now|today|ongoing)';

const RANGE = new RegExp(`(${POINT})\\s*(?:-|–|—|to|until)\\s*(${POINT}|${NOW})`, 'i');
const YEAR = /\b(?:19|20)\d{2}\b/g;

// '2021 – Present' in a line, with the rest of that line
const findRange = (line) => {
  const match = RANGE.exec(line);
  if (!match) return null;
  const rest = line.replace(match[0], ' ').replace(/[([]\s*[)\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,|–—-]+|[\s,|–—-]+$/g, '');
  return { start: match[1], end: new RegExp(`^${NOW}$`, 'i').test(match[2]) ? 'Present' : match[2], rest };
};

const lastYear = (line) => line.match(YEAR)?.at(-1);

// Months since year 0, so that dates can be subtracted
const toMonths = (date, now) => {
  if (date === 'Present') return now.getFullYear() * 12 + now.getMonth();
  const year = Number(lastYear(date));
  const named = MONTHS.indexOf(date.slice(0, 3).toLowerCase());
  const numbered = /^(\d{1,2})[/.]/.exec(date);
  return year * 12 + (numbered ? Number(numbered[1]) - 1 : Math.max(named, 0));
};

// Whole years worked. Jobs held at the same time count once.
const yearsWorked = (jobs, now = new Date()) => {
  const periods = jobs
    .filter((job) => job.start_date)
    .map((job) => [toMonths(job.start_date, now), toMonths(job.end_date, now)])
    .sort(([a], [b]) => a - b);
  let months = 0;
  let reached = 0;
  for (const [start, end] of periods) {
    months += Math.max(0, end - Math.max(start, reached));
    reached = Math.max(reached, end);
  }
  return Math.floor(months / 12);
};

module.exports = { findRange, lastYear, yearsWorked };
