process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

jest.mock('../config/database', () => ({
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
  testConnection: jest.fn().mockResolvedValue(false),
  query: jest.fn()
}));

const jwt = require('jsonwebtoken');
const request = require('supertest');
const { app } = require('../app');
const db = require('../config/database');
const { LINK_LIFETIME_SECONDS, signCvFilename, signUploadPath } = require('../utils/fileLinks');

const name = `file-links-test-${process.pid}.pdf`;
const folders = ['cvs', 'contracts', 'signed_contracts', 'profile_images', 'other'];

const files = Object.fromEntries(folders.map((folder) => [`${folder}/${name}`, Buffer.from(`private ${folder}`)]));

const answerFiles = async (sql, params) => {
  if (!sql.includes('"Stored_File"')) return { rowCount: 0, rows: [] };
  const content = files[params.join('/')];
  return { rows: content ? [{ content }] : [] };
};

beforeEach(() => db.query.mockImplementation(answerFiles));

afterEach(() => jest.restoreAllMocks());

describe('private file links', () => {
  it.each([`/cv/${name}`, `/uploads/cvs/${name}`, `/uploads/contracts/${name}`, `/uploads/signed_contracts/${name}`])(
    'refuses %s without a signature',
    async (url) => {
      const res = await request(app).get(url);
      expect(res.status).toBe(403);
      expect(res.text).not.toContain('private');
    }
  );

  it.each(['cvs', 'contracts', 'signed_contracts'])('serves a signed link from %s', async (folder) => {
    const res = await request(app).get(signUploadPath(`/uploads/${folder}/${name}`));
    expect(res.status).toBe(200);
    expect(res.body.toString()).toBe(`private ${folder}`);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('serves the CV link that clients build from stored_filename', async () => {
    const res = await request(app).get(`/cv/${signCvFilename(name)}`);
    expect(res.status).toBe(200);
  });

  it('refuses a link once it expires', async () => {
    const link = signUploadPath(`/uploads/contracts/${name}`);
    const later = Date.now() + (LINK_LIFETIME_SECONDS + 1) * 1000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    expect((await request(app).get(link)).status).toBe(403);
  });

  it('refuses a changed expiry, filename, folder or signature', async () => {
    const link = signUploadPath(`/uploads/contracts/${name}`);
    const changed = [
      link.replace(/expires=\d+/, 'expires=9999999999'),
      link.replace(name, 'another.pdf'),
      link.replace('/contracts/', '/cvs/'),
      link.replace(/signature=\w+/, 'signature=abc'),
      `${link}&signature=abc`
    ];
    for (const url of changed) expect((await request(app).get(url)).status).toBe(403);
  });

  it('returns 404 for a signed file that no longer exists', async () => {
    expect((await request(app).get(signUploadPath('/uploads/contracts/gone.pdf'))).status).toBe(404);
  });

  it('keeps profile images public and serves no other folder', async () => {
    expect((await request(app).get(`/uploads/profile_images/${name}`)).status).toBe(200);
    expect((await request(app).get(`/uploads/other/${name}`)).status).toBe(404);
  });

  it('leaves missing and external paths alone', () => {
    expect(signUploadPath(null)).toBeNull();
    expect(signUploadPath('https://example.com/a.pdf')).toBe('https://example.com/a.pdf');
  });
});

describe('GET /api/associate/hired-freelancers', () => {
  it('returns contract links that open', async () => {
    db.query.mockImplementation(async (sql, params) => {
      if (sql.includes('"Stored_File"')) return answerFiles(sql, params);
      if (sql.includes('FROM "User"')) return { rowCount: 1, rows: [{ user_id: 3, user_type: 'associate', is_active: true, is_verified: true }] };
      if (sql.includes('contract_pdf_path')) return { rowCount: 1, rows: [{ hire_id: 1, contract_pdf_path: `/uploads/contracts/${name}`, signed_contract_pdf_path: null }] };
      return { rowCount: 1, rows: [{ associate_id: 10 }] };
    });
    const res = await request(app)
      .get('/api/associate/hired-freelancers')
      .set('Authorization', `Bearer ${jwt.sign({ userId: 3 }, process.env.JWT_SECRET)}`);
    expect(res.status).toBe(200);
    const [hire] = res.body.hired_freelancers;
    expect(hire.signed_contract_pdf_path).toBeNull();
    expect((await request(app).get(hire.contract_pdf_path)).status).toBe(200);
  });
});
