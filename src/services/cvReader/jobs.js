// Jobs are found by their dates: every job has some, and little else does.
const { BULLET } = require('./text');
const { findRange } = require('./dates');
const { JOB_TITLE, splitParts } = require('./words');

const isShort = (line) => Boolean(line) && !line.startsWith(BULLET) && line.length <= 90 && !/[.;]$/.test(line);

// 'Developer at Acme', 'Developer, Acme', 'Acme | Developer' -> its parts
const splitHeader = (line) => {
  const parts = splitParts(line);
  if (parts.length > 1) return parts;
  const [title, company] = line.split(/\s+(?:at|@)\s+/);
  if (company) return [title, company];
  const [first, ...rest] = line.split(/,\s*/);
  return rest.length > 0 ? [first, rest.join(', ')] : [line];
};

const nameParts = (parts) => {
  const title = parts.find((part) => JOB_TITLE.test(part)) || parts[0] || '';
  return { title, company: parts.find((part) => part !== title) || '' };
};

// The lines that name the job around its dates. `from` is where the previous
// job's own lines end.
const findHeader = (lines, dates, from) => {
  const { index, range } = dates;
  const next = lines[index + 1];
  if (range.rest) {
    const parts = splitHeader(range.rest);
    // 'Acme   2020 – 2022', with the title on the line below or above
    if (parts.length === 1 && isShort(next) && !findRange(next)) return { start: index, end: index + 1, parts: [...parts, ...splitHeader(next)] };
    if (parts.length === 1 && index > from && isShort(lines[index - 1])) return { start: index - 1, end: index, parts: [...splitHeader(lines[index - 1]), ...parts] };
    return { start: index, end: index, parts };
  }
  if (index > from && isShort(lines[index - 1])) {
    const parts = splitHeader(lines[index - 1]);
    if (parts.length === 1 && index - 1 > from && isShort(lines[index - 2])) {
      return { start: index - 2, end: index, parts: [...splitHeader(lines[index - 2]), ...parts] };
    }
    return { start: index - 1, end: index, parts };
  }
  const below = [next, lines[index + 2]].filter((line, offset, all) => isShort(line) && !findRange(line) && (offset === 0 || isShort(all[0])));
  const first = below.length > 0 ? splitHeader(below[0]) : [];
  const used = first.length > 1 ? 1 : below.length;
  return { start: index, end: index + used, parts: first.length > 1 ? first : below };
};

const readJobs = (lines) => {
  const headers = [];
  lines.forEach((line, index) => {
    const range = line.startsWith(BULLET) ? null : findRange(line);
    if (!range) return;
    const from = headers.length > 0 ? headers.at(-1).end + 1 : 0;
    if (index >= from) headers.push({ range, ...findHeader(lines, { index, range }, from) });
  });
  return headers.map(({ range, end, parts }, position) => ({
    ...nameParts(parts),
    start_date: range.start,
    end_date: range.end,
    description: lines.slice(end + 1, headers[position + 1]?.start).join('\n')
  }));
};

module.exports = { readJobs };
