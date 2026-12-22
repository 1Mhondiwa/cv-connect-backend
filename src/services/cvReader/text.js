// Turns an uploaded file into clean lines of text
const path = require('path');
const mammoth = require('mammoth');
const WordExtractor = require('word-extractor');

// A PDF only knows where each piece of text sits. Pieces at one height are a
// line, and a wide space between two of them separates columns.
const COLUMN_GAP = 15;

const joinItems = (items) => {
  let text = '';
  let previous = null;
  let space = '';
  for (const item of items) {
    // A gap can come as one wide space, so spaces are not measured
    if (!item.str.trim()) {
      space = ' ';
      continue;
    }
    if (previous && Math.abs(previous.y - item.y) > 2) text += '\n';
    else if (previous && item.x - (previous.x + previous.width) > COLUMN_GAP) text += '\t';
    else text += space;
    text += item.str;
    previous = item;
    space = '';
  }
  return text;
};

const readPdf = async (content) => {
  // The package only exists as an ES module, so it cannot be required
  const { extractTextItems } = await import('unpdf');
  const { items: pages } = await extractTextItems(new Uint8Array(content));
  return pages.map(joinItems).join('\n');
};

const READERS = {
  '.pdf': readPdf,
  '.docx': async (content) => (await mammoth.extractRawText({ buffer: content })).value,
  '.doc': async (content) => (await new WordExtractor().extract(content)).getBody(),
  '.txt': async (content) => content.toString('utf8')
};

const BULLET = '•';

const cleanLine = (line) =>
  line
    .replace(/^\s*[•*▪●○■◦‣–-]\s+/, `${BULLET} `)
    .trim()
    // A wide gap separates columns: 'Acme      2020 - 2022'
    .replace(/\t+| {3,}/g, ' | ')
    .replace(/\s+/g, ' ');

const isNoise = (line) => !/[\p{L}\d]/u.test(line) || /^page \d+( of \d+)?$/i.test(line) || /^(curriculum vitae|resume|résumé|cv)$/i.test(line);

const readLines = async (content, filename) => {
  const text = await READERS[path.extname(filename).toLowerCase()](content);
  const lines = text.split(/\r\n|\r|\n/).map(cleanLine).filter((line) => !isNoise(line));
  if (lines.length === 0) throw new Error('The file has no text. It may be a scan.');
  return lines;
};

module.exports = { BULLET, readLines };
