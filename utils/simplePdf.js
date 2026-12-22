// utils/simplePdf.js
// One page of plain text as a PDF, enough for example documents.
const escape = (text) => text
  .normalize('NFD').replace(/[^\x20-\x7e]/g, '')
  .replace(/[\\()]/g, (character) => `\\${character}`);

const buildPdf = (title, lines) => {
  const text = [
    'BT /F1 22 Tf 60 770 Td', `(${escape(title)}) Tj`, '/F1 12 Tf 0 -36 Td',
    ...lines.map((line) => `(${escape(line)}) Tj 0 -20 Td`), 'ET'
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`, 'latin1');
};

module.exports = { buildPdf };
