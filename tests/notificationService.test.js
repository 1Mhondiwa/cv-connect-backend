jest.mock('../config/database', () => ({ query: jest.fn() }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), error: jest.fn() }));

const db = require('../config/database');
const logger = require('../utils/logger');
const NotificationService = require('../services/notificationService');

describe('NotificationService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('createNotification', () => {
    it('serialises the data payload and returns the inserted row', async () => {
      const row = { notification_id: 5, title: 'Interview scheduled' };
      db.query.mockResolvedValue({ rows: [row] });

      const result = await NotificationService.createNotification({
        user_id: 3,
        notification_type: 'interview',
        title: 'Interview scheduled',
        message: 'Your interview is booked',
        data: { interview_id: 9 },
      });

      expect(result).toBe(row);
      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toMatch(/INSERT INTO "Notification"/);
      expect(params).toEqual([3, 'interview', 'Interview scheduled', 'Your interview is booked', '{"interview_id":9}', null]);
    });

    it('stores null when no data is given', async () => {
      db.query.mockResolvedValue({ rows: [{}] });
      await NotificationService.createNotification({
        user_id: 1, notification_type: 't', title: 'a', message: 'b',
      });
      expect(db.query.mock.calls[0][1][4]).toBeNull();
    });

    it('logs and rethrows a database error', async () => {
      const err = new Error('db down');
      db.query.mockRejectedValue(err);
      await expect(
        NotificationService.createNotification({ user_id: 1, notification_type: 't', title: 'a', message: 'b' })
      ).rejects.toBe(err);
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('sendNotification', () => {
    const notification = {
      notification_id: 7, user_id: 3, notification_type: 'interview',
      title: 'Interview scheduled', message: 'Tomorrow at 10', data: { interview_id: 9 },
      created_at: '2026-12-10T10:00:00Z',
    };

    it('emits to the user room and marks the notification sent', async () => {
      const emit = jest.fn();
      db.query.mockResolvedValue({ rows: [] });

      await NotificationService.sendNotification({ to: jest.fn(() => ({ emit })) }, notification);

      expect(emit).toHaveBeenCalledWith('notification', expect.objectContaining({
        type: 'interview_notification',
        notification: expect.objectContaining({ notification_id: 7, title: 'Interview scheduled' }),
      }));
      expect(db.query).toHaveBeenCalledWith('UPDATE "Notification" SET is_sent = true WHERE notification_id = $1', [7]);
    });

    it('logs and rethrows when the socket fails', async () => {
      const err = new Error('socket closed');
      const io = { to: () => ({ emit: () => { throw err } }) };
      await expect(NotificationService.sendNotification(io, notification)).rejects.toBe(err);
      expect(logger.error).toHaveBeenCalled();
    });
  });
});
