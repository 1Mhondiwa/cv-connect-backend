const db = require('../config/database');
const { conflict, notFound } = require('../utils/errors');

const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

// How many freelancers have each skill, the most common first
const listAll = async () => {
  const { rows } = await db.query(
    `SELECT s.skill_id, s.name, COUNT(fs.freelancer_id)::int AS freelancer_count
     FROM skills s LEFT JOIN freelancer_skills fs ON fs.skill_id = s.skill_id
     GROUP BY s.skill_id ORDER BY freelancer_count DESC, s.name`
  );
  return rows;
};

// "react" and "React" are one skill, spelled the way it was first written.
const add = async (freelancerId, { name, level, years }, client = db) => {
  const { rows: [skill] } = await client.query(
    `INSERT INTO skills (name) VALUES ($1)
     ON CONFLICT (LOWER(name)) DO UPDATE SET name = skills.name RETURNING skill_id`,
    [name]
  );
  const { rows: [added] } = await client.query(
    `INSERT INTO freelancer_skills (freelancer_id, skill_id, proficiency_level, years_experience)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (freelancer_id, skill_id) DO NOTHING RETURNING freelancer_skill_id`,
    [freelancerId, skill.skill_id, level, years || 0]
  );
  if (!added) throw conflict('You already have this skill in your profile');
  return added.freelancer_skill_id;
};

const update = async (freelancerId, id, { level, years }) => {
  const { rowCount } = await db.query(
    `UPDATE freelancer_skills SET proficiency_level = $1, years_experience = $2
     WHERE freelancer_skill_id = $3 AND freelancer_id = $4`,
    [level, years || 0, id, freelancerId]
  );
  if (rowCount === 0) throw notFound('Skill not found in your profile');
};

const remove = async (freelancerId, id) => {
  const { rowCount } = await db.query(
    'DELETE FROM freelancer_skills WHERE freelancer_skill_id = $1 AND freelancer_id = $2',
    [id, freelancerId]
  );
  if (rowCount === 0) throw notFound('Skill not found in your profile');
};

const replaceAll = async (client, freelancerId, skills) => {
  await client.query('DELETE FROM freelancer_skills WHERE freelancer_id = $1', [freelancerId]);
  for (const skill of skills) {
    await add(freelancerId, { name: skill.name, level: skill.proficiency, years: skill.years_experience }, client);
  }
};

module.exports = { LEVELS, listAll, add, update, remove, replaceAll };
