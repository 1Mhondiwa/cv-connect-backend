const MAX_LIMIT = 100;

const between = (value, min, max, fallback) => {
  const number = Number.parseInt(value, 10);
  return Number.isNaN(number) ? fallback : Math.min(Math.max(number, min), max);
};

// Turns ?page=2&limit=20 into safe numbers for LIMIT and OFFSET.
const readPage = ({ page, limit }, defaultLimit = 20) => {
  const number = between(page, 1, 1_000_000, 1);
  const size = between(limit, 1, MAX_LIMIT, defaultLimit);
  return { page: number, limit: size, offset: (number - 1) * size };
};

const describePage = ({ page, limit }, total) => ({ page, limit, total, total_pages: Math.ceil(total / limit) });

module.exports = { readPage, describePage };
