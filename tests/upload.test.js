const express = require('express');
const request = require('supertest');
const fs = require('fs');
const { uploadCV, uploadProfileImage, uploadSignedContract } = require('../middleware/upload');

const saved = [];

const appFor = (middleware) => {
  const app = express();
  app.post('/x', middleware, (req, res) => {
    if (req.file) saved.push(req.file.path);
    res.json({ ok: true, filename: req.file?.filename });
  });
  // multer forwards its errors here
  app.use((err, req, res, _next) => res.status(400).json({ error: err.message }));
  return app;
};

afterAll(() => {
  for (const p of saved) {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

describe('upload middleware', () => {
  describe('CV uploads', () => {
    const app = appFor(uploadCV.single('cv'));

    it('accepts a PDF and stores it under uploads/cvs', async () => {
      const res = await request(app).post('/x').attach('cv', Buffer.from('%PDF-1.4'), 'Tapiwanashe_Mhondiwa_CV.pdf');
      expect(res.status).toBe(200);
      expect(res.body.filename).toMatch(/^cv-\d+-\d+\.pdf$/);
      expect(saved[saved.length - 1]).toContain('uploads/cvs');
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
    });
  });

  describe('profile image uploads', () => {
    const app = appFor(uploadProfileImage.single('image'));

    it('accepts a PNG', async () => {
      const res = await request(app).post('/x').attach('image', Buffer.from('89504e47', 'hex'), 'me.png');
      expect(res.status).toBe(200);
      expect(saved[saved.length - 1]).toContain('uploads/profile_images');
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
      expect(saved[saved.length - 1]).toContain('uploads/signed_contracts');
    });

    it('rejects anything that is not a PDF', async () => {
      const res = await request(app).post('/x').attach('contract', Buffer.from('doc'), 'signed.docx');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Only PDF files are allowed for signed contracts/);
    });
  });
});
