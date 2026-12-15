jest.mock('../config/database', () => ({ query: jest.fn() }));
jest.mock('../utils/logger', () => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn() }));

const db = require('../config/database');
const { trackVisitor, visitorTrackingRateLimit, detectDeviceType } = require('../middleware/visitorTracking');

const reqFor = (over = {}) => ({
  method: 'GET',
  path: '/about',
  originalUrl: '/about',
  ip: '203.0.113.9',
  headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0)' },
  connection: { remoteAddress: '203.0.113.9' },
  ...over,
});

describe('visitorTracking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    db.query.mockResolvedValue({ rows: [] });
    delete global.visitorTrackingCache;
  });

  describe('detectDeviceType', () => {
    it.each([
      ['Mozilla/5.0 (Linux; Android 14)', 'mobile'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 'mobile'],
      ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'desktop'],
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', 'desktop'],
      ['Mozilla/5.0 (X11; Linux x86_64)', 'desktop'],
      ['Some Tablet/1.0', 'tablet'],
      ['curl/8.0', 'unknown'],
      [null, 'unknown'],
    ])('classifies %s as %s', (ua, expected) => {
      expect(detectDeviceType(ua)).toBe(expected);
    });
  });

  describe('trackVisitor', () => {
    it('records a plain page view', async () => {
      const next = jest.fn();
      await trackVisitor(reqFor(), {}, next);
      expect(db.query).toHaveBeenCalledTimes(1);
      const params = db.query.mock.calls[0][1];
      expect(params[1]).toBe('203.0.113.9');
      expect(params[3]).toBe('desktop');
      expect(params[6]).toBe('/about');
      expect(next).toHaveBeenCalled();
    });

    it('skips non-GET requests', async () => {
      const next = jest.fn();
      await trackVisitor(reqFor({ method: 'POST' }), {}, next);
      expect(db.query).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
    });

    it('skips API and static paths', async () => {
      const next = jest.fn();
      await trackVisitor(reqFor({ path: '/api/users', originalUrl: '/api/users' }), {}, next);
      await trackVisitor(reqFor({ path: '/favicon.ico', originalUrl: '/favicon.ico' }), {}, next);
      await trackVisitor(reqFor({ path: '/assets/logo.png', originalUrl: '/assets/logo.png' }), {}, next);
      expect(db.query).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(3);
    });

    it('never breaks the request when the insert fails', async () => {
      db.query.mockRejectedValue(new Error('db down'));
      const next = jest.fn();
      await trackVisitor(reqFor(), {}, next);
      expect(next).toHaveBeenCalled();
    });
  });

  describe('visitorTrackingRateLimit', () => {
    it('tracks one visit per session, page and day', async () => {
      const next = jest.fn();
      await visitorTrackingRateLimit(reqFor({ sessionID: 's1' }), {}, next);
      await visitorTrackingRateLimit(reqFor({ sessionID: 's1' }), {}, next);
      expect(db.query).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledTimes(2);
    });

    it('tracks a different page separately', async () => {
      const next = jest.fn();
      await visitorTrackingRateLimit(reqFor({ sessionID: 's1' }), {}, next);
      await visitorTrackingRateLimit(reqFor({ sessionID: 's1', path: '/contact', originalUrl: '/contact' }), {}, next);
      expect(db.query).toHaveBeenCalledTimes(2);
    });
  });
});
