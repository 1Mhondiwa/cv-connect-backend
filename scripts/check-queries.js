// Asks PostgreSQL to parse and plan every query in the code against the real
// schema, so a wrong table or column name fails here and not for a user.
const fs = require('fs');
const path = require('path');
const espree = require('espree');
const { pool } = require('../config/database');

const root = path.join(__dirname, '..');
const folders = ['routes', 'controllers', 'services', 'utils', 'middleware', 'realtime'];

const walk = (node, visit) => {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
};

const queriesIn = (file) => {
  const found = [];
  const tree = espree.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', loc: true });
  walk(tree, (node) => {
    let text;
    if (node.type === 'Literal' && typeof node.value === 'string') text = node.value;
    if (node.type === 'TemplateLiteral') text = node.quasis.map((part) => part.value.cooked).join('${}');
    if (text && /^\s*(SELECT|INSERT INTO|UPDATE|DELETE FROM|WITH)\s/.test(text)) {
      found.push({ text, where: `${path.relative(root, file)}:${node.loc.start.line}` });
    }
  });
  return found;
};

const main = async () => {
  const files = folders.flatMap((folder) =>
    fs.readdirSync(path.join(root, folder)).filter((name) => name.endsWith('.js')).map((name) => path.join(root, folder, name))
  );
  const queries = files.flatMap(queriesIn);
  const dynamic = queries.filter(({ text }) => text.includes('${}'));
  const client = await pool.connect();
  let failures = 0;
  for (const { text, where } of queries.filter((query) => !dynamic.includes(query))) {
    try {
      await client.query(`PREPARE checked AS ${text}`);
      await client.query('DEALLOCATE checked');
    } catch (error) {
      failures += 1;
      console.error(`${where}  ${error.message}`);
    }
  }
  client.release();
  if (process.argv.includes('--verbose')) dynamic.forEach(({ where }) => console.log(`${where}  built at run time, not checked`));
  console.log(`${queries.length - dynamic.length} queries checked, ${failures} failed, ${dynamic.length} built at run time`);
  process.exitCode = failures ? 1 : 0;
};

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
