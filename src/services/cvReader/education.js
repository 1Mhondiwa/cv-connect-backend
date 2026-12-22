const { BULLET } = require('./text');
const { findRange, lastYear } = require('./dates');
const { SCHOOL } = require('./words');

const DEGREE = new RegExp(
  [
    '(?:bachelor|master|doctor)(?:[’\']?s)?(?: degree)?(?: of (?:science|arts|commerce|engineering|technology|laws?|education|business administration|philosophy|medicine))?',
    '(?:advanced|national|higher|postgraduate|graduate|high school)?\\s*(?:diploma|certificate)',
    'national senior certificate|matric(?:ulation)?|a[- ]levels?|o[- ]levels?|ged|honou?rs|associate degree',
    'b\\.?\\s?(?:sc|a|com|eng|tech|ed|ba|s)\\.?(?:\\s?\\(?hons?\\)?\\.?)?|m\\.?\\s?(?:sc|a|com|eng|tech|ed|ba|s|phil)\\.?|ph\\.?\\s?d\\.?|ll\\.?[bm]\\.?'
  ].map((part) => `(?:${part})`).join('|'),
  'i'
);
const STARTS_WITH_DEGREE = new RegExp(`^(${DEGREE.source})(?![\\w])`, 'i');

const withoutDates = (line) => (findRange(line)?.rest ?? line.replace(/[([]?\b(?:19|20)\d{2}\b[)\]]?/g, '')).replace(/^[\s,|–—-]+|[\s,|–—-]+$/g, '').trim();

const splitLine = (line) => withoutDates(line.replace(BULLET, '').trim()).split(/\s+[|–—-]\s+|,\s+/).filter(Boolean);

// 'BSc in Computer Science' -> the degree and what it was about
const readDegree = (part) => {
  const degree = STARTS_WITH_DEGREE.exec(part)?.[1];
  if (!degree) return null;
  return { degree: degree.trim(), field: part.slice(degree.length).replace(/^[\s:(,]*(?:(?:in|of)\s+)?/i, '').replace(/^([^(]*)\)$/, '$1').trim() };
};

const readLine = (line) => {
  const parts = splitLine(line);
  const degreePart = parts.find((part) => readDegree(part));
  return {
    ...(degreePart && readDegree(degreePart)),
    // 'BSc, Computer Science, Example University'
    extra: parts.filter((part) => part !== degreePart && !SCHOOL.test(part)),
    institution: parts.find((part) => SCHOOL.test(part)),
    year: lastYear(line)
  };
};

// A degree starts an entry. The school and the year are on the same line, on
// the lines below it, or right above it.
const readEducation = (lines) => {
  const entries = [];
  let above = {};
  for (const line of lines.map(readLine)) {
    const current = entries.at(-1);
    if (line.degree) {
      const isAboveFree = above.institution && !above.isUsed;
      entries.push({
        degree: line.degree,
        field: line.field || line.extra[0] || '',
        institution: line.institution || (isAboveFree ? above.institution : ''),
        year: line.year || (isAboveFree ? above.year : '') || ''
      });
      above = {};
    } else if (current && !current.institution && line.institution) {
      current.institution = line.institution;
      current.year ||= line.year || '';
    } else if (line.institution) {
      above = line;
    } else if (above.institution) {
      above.year ||= line.year;
    } else if (current) {
      current.year ||= line.year || '';
    }
  }
  // 'Certificate of good conduct' has neither a school nor a year
  return entries.filter((entry) => entry.institution || entry.year);
};

module.exports = { readEducation };
