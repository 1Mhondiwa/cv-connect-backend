jest.mock('../services/notificationService', () => ({
  getPendingScheduledNotifications: jest.fn(),
  sendNotification: jest.fn(),
}));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const NotificationService = require('../services/notificationService');
const processor = require('../services/scheduledNotificationProcessor');

describe('scheduledNotificationProcessor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    processor.stop();
    delete global.io;
  });

  afterEach(() => {
    processor.stop();
    jest.useRealTimers();
  });

  it('polls every 30 seconds once started', async () => {
    NotificationService.getPendingScheduledNotifications.mockResolvedValue([]);
    processor.start();
    expect(setInterval).toBeDefined();
    jest.advanceTimersByTime(30000);
    await Promise.resolve();
    expect(NotificationService.getPendingScheduledNotifications).toHaveBeenCalledTimes(1);
  });

  it('does not start a second interval when already running', () => {
    processor.start();
    const firstId = processor.intervalId;
    processor.start();
    expect(processor.intervalId).toBe(firstId);
  });

  it('clears the interval and resets state on stop', () => {
    processor.start();
    const id = processor.intervalId;
    const clearSpy = jest.spyOn(global, 'clearInterval');
    processor.stop();
    expect(clearSpy).toHaveBeenCalledWith(id);
    expect(processor.isRunning).toBe(false);
  });

  it('sends each pending notification over the socket', async () => {
    const io = {};
    global.io = io;
    const pending = [{ notification_id: 1, title: 'Interview tomorrow' }, { notification_id: 2, title: 'Offer' }];
    NotificationService.getPendingScheduledNotifications.mockResolvedValue(pending);
    NotificationService.sendNotification.mockResolvedValue();

    await processor.processPendingNotifications();

    expect(NotificationService.sendNotification).toHaveBeenCalledTimes(2);
    expect(NotificationService.sendNotification).toHaveBeenCalledWith(io, pending[0]);
  });

  it('leaves notifications queued when there is no socket', async () => {
    NotificationService.getPendingScheduledNotifications.mockResolvedValue([{ notification_id: 1, title: 'x' }]);
    await processor.processPendingNotifications();
    expect(NotificationService.sendNotification).not.toHaveBeenCalled();
  });

  it('continues after a single notification fails', async () => {
    global.io = {};
    NotificationService.getPendingScheduledNotifications.mockResolvedValue([{ notification_id: 1 }, { notification_id: 2 }]);
    NotificationService.sendNotification.mockRejectedValueOnce(new Error('socket closed')).mockResolvedValueOnce();

    await processor.processPendingNotifications();

    expect(NotificationService.sendNotification).toHaveBeenCalledTimes(2);
  });
});
