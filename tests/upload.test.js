jest.mock('../config/database', () => ({ query: jest.fn().mockResolvedValue({ rows: [] }) }));

const express = require('express');
const db = require('../config/database');
const request = require('supertest');
const { uploadCV, uploadProfileImage, uploadSignedContract } = require('../middleware/upload');

const appFor = (middleware) => {
  const app = express();
  app.post('/x', middleware, (req, res) => res.json({ ok: true, filename: req.file?.filename }));
  // multer forwards its errors here
  app.use((err, req, res, _next) => res.status(400).json({ error: err.message }));
  return app;
};

const savedFolder = () => db.query.mock.calls.at(-1)[1][0];

beforeEach(() => db.query.mockClear());

describe('upload middleware', () => {
  describe('CV uploads', () => {
    const app = appFor(uploadCV.single('cv'));

    it('accepts a PDF and saves it with the CVs', async () => {
      const res = await request(app).post('/x').attach('cv', Buffer.from('%PDF-1.4'), 'Tapiwanashe_Mhondiwa_CV.pdf');
      expect(res.status).toBe(200);
      expect(res.body.filename).toMatch(/^cv-[0-9a-f-]{36}\.pdf$/);
      expect(savedFolder()).toBe('cvs');
    });

    it('rejects a disallowed extension', async () => {
      const res = await request(app).post('/x').attach('cv', Buffer.from('MZ'), 'resume.exe');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Only PDF, DOCX, DOC, and TXT/);
    });

    it('rejects a file over the size limit', async () => {
      const big = Buffer.alloc(6 * 1024 * 1024);
      const res = await request(app).post('/x').attach('cv', big, 'big.pdf');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/File too large/i);
      expect(db.query).not.toHaveBeenCalled();
    });
  });

  describe('profile image uploads', () => {
    const app = appFor(uploadProfileImage.single('image'));

    it('accepts a PNG', async () => {
      const res = await request(app).post('/x').attach('image', Buffer.from('89504e47', 'hex'), 'me.png');
      expect(res.status).toBe(200);
      expect(savedFolder()).toBe('profile_images');
    });

    it('rejects a PDF', async () => {
      const res = await request(app).post('/x').attach('image', Buffer.from('%PDF'), 'me.pdf');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Only JPG, JPEG, and PNG/);
    });
  });

  describe('signed contract uploads', () => {
    const app = appFor(uploadSignedContract.single('contract'));

    it('accepts a PDF', async () => {
      const res = await request(app).post('/x').attach('contract', Buffer.from('%PDF-1.4'), 'signed.pdf');
      expect(res.status).toBe(200);
      expect(savedFolder()).toBe('signed_contracts');
    });

    it('rejects anything that is not a PDF', async () => {
      const res = await request(app).post('/x').attach('contract', Buffer.from('doc'), 'signed.docx');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Only PDF files are allowed for signed contracts/);
    });
  });
});
