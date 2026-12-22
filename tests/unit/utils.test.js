const { checkEnv } = require('../../src/config/env');
const { sendEmail } = require('../../src/services/mail');
const logger = require('../../src/utils/logger');
const { describePage, readPage } = require('../../src/utils/pages');
const { hashPassword, passwordMatches, passwordProblem } = require('../../src/utils/passwords');
const { createToken, matchesSecret, userIdFrom } = require('../../src/utils/tokens');

const original = { ...process.env };
afterEach(() => {
  process.env = { ...original };
  jest.restoreAllMocks();
});

describe('passwords', () => {
  it.each(['Sh0rt!', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbers!!', 'NoSymbols123', '', undefined])('refuses %p', (password) => {
    expect(passwordProblem(password)).toEqual(expect.any(String));
  });

  it('accepts a strong one and stores only a hash', async () => {
    expect(passwordProblem('Strong!Pass42')).toBeFalsy();
    const hash = await hashPassword('Strong!Pass42');
    expect(hash).not.toContain('Strong');
    expect(await passwordMatches('Strong!Pass42', hash)).toBe(true);
    expect(await passwordMatches('strong!pass42', hash)).toBe(false);
  });
});

it('puts the user in a token that nobody can change', () => {
  const token = createToken(7);
  expect(userIdFrom(token)).toBe(7);
  expect(userIdFrom(`${token}x`)).toBeFalsy();
  expect(userIdFrom(undefined)).toBeFalsy();
});

it('compares secrets, and an unset one matches nothing', () => {
  expect(matchesSecret('key', 'key')).toBe(true);
  expect(matchesSecret('other', 'key')).toBe(false);
  expect(matchesSecret(undefined, undefined)).toBe(false);
  expect(matchesSecret('', '')).toBe(false);
});

it('turns page numbers from an address into safe ones', () => {
  expect(readPage({})).toEqual({ page: 1, limit: 20, offset: 0 });
  expect(readPage({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, offset: 20 });
  expect(readPage({ page: '-5', limit: '9999' })).toEqual({ page: 1, limit: 100, offset: 0 });
  expect(describePage({ page: 1, limit: 20 }, 41).total_pages).toBe(3);
});

it('names every setting that is missing', () => {
  ['JWT_SECRET', 'DATABASE_URL', 'DB_HOST'].forEach((name) => delete process.env[name]);
  expect(checkEnv).toThrow('JWT_SECRET, DATABASE_URL');
});

it('logs only what the level allows, with the stack of an error', () => {
  const [log, error] = [jest.spyOn(console, 'log').mockImplementation(() => {}), jest.spyOn(console, 'error').mockImplementation(() => {})];
  process.env.LOG_LEVEL = 'warn';
  logger.info('quiet');
  logger.error('loud', new Error('boom'));
  expect(log).not.toHaveBeenCalled();
  expect(error.mock.calls[0][0]).toMatch(/\[ERROR\] loud Error: boom\n\s+at /);
});

describe('email', () => {
  const email = { to: 'a@example.com', subject: 'Hello', text: 'Hi' };

  it('is skipped without a key', async () => {
    const send = jest.spyOn(global, 'fetch');
    expect(await sendEmail(email)).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('is sent with one, and a failure never stops the request', async () => {
    Object.assign(process.env, { RESEND_API_KEY: 'key', EMAIL_FROM: 'CV Connect <hi@example.com>' });
    const send = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('offline'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendEmail(email)).toBe(true);
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ from: 'CV Connect <hi@example.com>', to: ['a@example.com'], subject: 'Hello', text: 'Hi' });
    expect(await sendEmail(email)).toBe(false);
  });
});
