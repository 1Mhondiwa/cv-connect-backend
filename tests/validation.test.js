const express = require('express');
const request = require('supertest');
const {
  validateLogin,
  validateUserRegistration,
  validateAssociateCreation,
  validatePasswordChange,
} = require('../middleware/validation');

// Mount a chain the way a route would, with a terminal handler that records a pass.
const appFor = (chain) => {
  const app = express();
  app.use(express.json());
  app.post('/x', chain, (req, res) => res.status(200).json({ passed: true }));
  return app;
};

const messages = (res) => (res.body.errors || []).map((e) => e.msg);

describe('validation middleware', () => {
  describe('validateLogin', () => {
    const app = appFor(validateLogin);

    it('rejects an invalid email', async () => {
      const res = await request(app).post('/x').send({ email: 'not-an-email', password: 'x' });
      expect(res.status).toBe(400);
      expect(messages(res)).toContain('Please provide a valid email');
    });

    it('rejects a missing password', async () => {
      const res = await request(app).post('/x').send({ email: 'me@example.com' });
      expect(res.status).toBe(400);
      expect(messages(res)).toContain('Password is required');
    });

    it('passes a valid login body through', async () => {
      const res = await request(app).post('/x').send({ email: 'me@example.com', password: 'secret' });
      expect(res.status).toBe(200);
      expect(res.body.passed).toBe(true);
    });
  });

  describe('validateUserRegistration', () => {
    const app = appFor(validateUserRegistration);

    it('rejects a weak password with the validator first error', async () => {
      const res = await request(app).post('/x').send({ email: 'me@example.com', password: 'abc' });
      expect(res.status).toBe(400);
      expect(messages(res)[0]).toMatch(/password/i);
    });

    it('passes a strong password through', async () => {
      const res = await request(app).post('/x').send({ email: 'me@example.com', password: 'Str0ng!Passw0rd' });
      expect(res.status).toBe(200);
    });
  });

  describe('validateAssociateCreation', () => {
    const app = appFor(validateAssociateCreation);

    it('lists every missing required field', async () => {
      const res = await request(app).post('/x').send({ email: 'me@example.com', password: 'Str0ng!Passw0rd' });
      expect(res.status).toBe(400);
      expect(messages(res)).toEqual(
        expect.arrayContaining(['Industry is required', 'Contact person is required', 'Phone number is required'])
      );
    });
  });

  describe('validatePasswordChange', () => {
    const app = appFor(validatePasswordChange);

    it('requires the old password', async () => {
      const res = await request(app).post('/x').send({ newPassword: 'Str0ng!Passw0rd' });
      expect(res.status).toBe(400);
      expect(messages(res)).toContain('Old password is required');
    });

    it('requires a strong new password', async () => {
      const res = await request(app).post('/x').send({ oldPassword: 'old', newPassword: 'abc' });
      expect(res.status).toBe(400);
      expect(messages(res)[0]).toMatch(/password/i);
    });
  });
});
