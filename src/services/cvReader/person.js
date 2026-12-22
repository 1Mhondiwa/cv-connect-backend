// The top of a CV: who it is, what they do and how to reach them
const { JOB_TITLE, SCHOOL, splitParts } = require('./words');

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?:\+|\b0|\()[\d\s().-]{7,20}\d/;
const LINKEDIN = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]+/i;
const GITHUB = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i;

const LOWER_CASE_PARTS = ['van', 'von', 'de', 'der', 'den', 'da', 'dos', 'du', 'di', 'la', 'le', 'bin', 'ibn', 'al', 'el'];
const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;

const isName = (text) => {
  const words = text.split(' ');
  return words.length >= 2 && words.length <= 5 && !JOB_TITLE.test(text) && !SCHOOL.test(text)
    && NAME_WORD.test(words[0]) && words.every((word) => NAME_WORD.test(word) || LOWER_CASE_PARTS.includes(word.toLowerCase()));
};

const titleCase = (word) => word.toLowerCase().replace(/(^|[-'’])\p{L}/gu, (letter) => letter.toUpperCase());

// 'LIAM VAN WYK' -> 'Liam van Wyk'
const fixCapitals = (word, index) => {
  if (word.length < 2 || word !== word.toUpperCase()) return word;
  return index > 0 && LOWER_CASE_PARTS.includes(word.toLowerCase()) ? word.toLowerCase() : titleCase(word);
};

const readName = (parts) => {
  const found = parts.map((part) => part.replace(/^(full )?name:\s*/i, '')).find(isName);
  if (!found) return {};
  const words = found.split(' ').map(fixCapitals);
  return { first_name: words[0], last_name: words.slice(1).join(' ') };
};

const readPhone = (lines) => {
  const found = lines.map((line) => PHONE.exec(line)?.[0].trim()).find((phone) => {
    const digits = phone?.replace(/\D/g, '').length;
    return digits >= 9 && digits <= 15;
  });
  return found || null;
};

const readUrl = (text, pattern) => {
  const url = pattern.exec(text)?.[0];
  return url ? url.replace(/^(?!https?:)/i, 'https://') : null;
};

const PLACE = /^\p{Lu}[\p{L}\d .'’-]+(?:,\s*[\p{L}\d .'’-]+){1,4}$/u;

const readAddress = (lines, parts) => {
  const labelled = lines.map((line) => /\b(?:address|location|residence)\s*:\s*([^|•]+)/i.exec(line)?.[1].trim()).find(Boolean);
  return labelled || parts.find((part) => PLACE.test(part) && !JOB_TITLE.test(part)) || null;
};

const readPerson = ({ top, other }) => {
  const lines = [...top, ...other];
  const parts = top.flatMap(splitParts);
  const text = lines.join('\n');
  return {
    first_name: null,
    last_name: null,
    ...readName(parts.slice(0, 8)),
    email: EMAIL.exec(text)?.[0] || null,
    phone: readPhone(lines),
    linkedin_url: readUrl(text, LINKEDIN),
    github_url: readUrl(text, GITHUB),
    address: readAddress(lines, parts),
    headline: parts.find((part) => part.length <= 80 && JOB_TITLE.test(part) && !part.endsWith('.')) || null
  };
};

module.exports = { readPerson };
