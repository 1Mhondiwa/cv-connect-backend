// tests/activityLogger.test.js — unit tests for the activity logging utility
jest.mock('../config/database', () => ({
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
  testConnection: jest.fn().mockResolvedValue(false),
  query: jest.fn()
}));

const db = require('../config/database');
const { logActivity } = require('../utils/activityLogger');

const baseActivity = {
  user_id: 7,
  role: 'associate',
  activity_type: 'freelancer_hired',
  status: 'Completed',
  details: 'Hired freelancer 3 for Build Website',
};

const insertResult = (overrides = {}) => ({
  rows: [
    {
      activity_id: 101,
      activity_date: '2026-09-01T10:00:00Z',
      ...overrides,
    },
  ],
});

describe('logActivity', () => {
  beforeEach(() => {
    db.query.mockReset();
    delete global.io;
  });

  test('inserts the activity and returns the inserted row', async () => {
    db.query.mockResolvedValueOnce(insertResult());

    const result = await logActivity(baseActivity);

    expect(db.query).toHaveBeenCalledTimes(1);
    const [query, params] = db.query.mock.calls[0];
    expect(query).toContain('INSERT INTO "Activity"');
    expect(query).toContain('RETURNING activity_id, activity_date');
    expect(params).toEqual([7, 'associate', 'freelancer_hired', 'Completed', 'Hired freelancer 3 for Build Website']);
    expect(result).toEqual({
      activity_id: 101,
      activity_date: '2026-09-01T10:00:00Z',
    });
  });

  test('applies the Completed status default', async () => {
    db.query.mockResolvedValueOnce(insertResult());

    await logActivity({
      user_id: 7,
      role: 'freelancer',
      activity_type: 'cv_uploaded',
    });

    expect(db.query.mock.calls[0][1][3]).toBe('Completed');
  });

  test('applies the null details default', async () => {
    db.query.mockResolvedValueOnce(insertResult());

    await logActivity({
      user_id: 7,
      role: 'freelancer',
      activity_type: 'cv_uploaded',
      status: 'Pending',
    });

    expect(db.query.mock.calls[0][1][4]).toBeNull();
  });

  test('pushes the activity to the user who did it', async () => {
    db.query.mockResolvedValueOnce(insertResult());
    const emit = jest.fn();
    global.io = { to: jest.fn(() => ({ emit })) };

    await logActivity(baseActivity);

    expect(global.io.to).toHaveBeenCalledWith(['user_7']);
    expect(emit).toHaveBeenCalledWith('new_activity', {
      activity_id: 101,
      activity_date: '2026-09-01T10:00:00Z',
      activity_type: 'freelancer_hired',
      status: 'Completed',
      details: 'Hired freelancer 3 for Build Website',
    });
  });

  test('still returns the activity when the push fails', async () => {
    db.query.mockResolvedValueOnce(insertResult());
    global.io = { to: () => { throw new Error('socket closed'); } };
    expect((await logActivity(baseActivity)).activity_id).toBe(101);
  });

  test('rethrows database errors', async () => {
    db.query.mockRejectedValueOnce(new Error('insert failed'));

    await expect(logActivity(baseActivity)).rejects.toThrow('insert failed');
  });
});
