const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const isOn = (level) => LEVELS[level] <= (LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info);

const describe = (detail) => (detail instanceof Error ? detail.stack : JSON.stringify(detail));

const write = (level, print) => (message, detail) => {
  if (!isOn(level)) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
  print(detail === undefined ? line : `${line} ${describe(detail)}`);
};

module.exports = {
  error: write('error', (line) => console.error(line)),
  warn: write('warn', (line) => console.warn(line)),
  info: write('info', (line) => console.log(line)),
  debug: write('debug', (line) => console.log(line))
};
