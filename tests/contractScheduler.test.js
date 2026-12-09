jest.mock('node-cron', () => ({ schedule: jest.fn() }));
jest.mock('../utils/contractManager', () => ({ updateExpiredContracts: jest.fn() }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), error: jest.fn() }));

const cron = require('node-cron');
const { updateExpiredContracts } = require('../utils/contractManager');
const scheduler = require('../services/contractScheduler');

describe('contractScheduler', () => {
  let job;

  beforeEach(() => {
    jest.clearAllMocks();
    if (scheduler.isRunning) scheduler.stop();
    job = { start: jest.fn(), stop: jest.fn(), nextDate: jest.fn(() => '2026-12-09T02:00:00Z') };
    cron.schedule.mockReturnValue(job);
  });

  it('schedules a daily 2 AM job and starts it', () => {
    scheduler.start();
    expect(cron.schedule).toHaveBeenCalledTimes(1);
    expect(cron.schedule.mock.calls[0][0]).toBe('0 2 * * *');
    expect(cron.schedule.mock.calls[0][2]).toMatchObject({ scheduled: false, timezone: 'UTC' });
    expect(job.start).toHaveBeenCalled();
    expect(scheduler.getStatus().isRunning).toBe(true);
  });

  it('does not schedule a second job when already running', () => {
    scheduler.start();
    scheduler.start();
    expect(cron.schedule).toHaveBeenCalledTimes(1);
  });

  it('stops the job and resets status', () => {
    scheduler.start();
    scheduler.stop();
    expect(job.stop).toHaveBeenCalled();
    expect(scheduler.getStatus()).toEqual({ isRunning: false, nextRun: null });
  });

  it('exposes the next run date while running', () => {
    scheduler.start();
    expect(scheduler.getStatus().nextRun).toBe('2026-12-09T02:00:00Z');
  });

  it('runNow returns the contract manager result', async () => {
    updateExpiredContracts.mockResolvedValue({ success: true, updated_count: 2, message: '2 contracts expired' });
    await expect(scheduler.runNow()).resolves.toMatchObject({ success: true, updated_count: 2 });
  });

  it('runNow returns a failure object when the manager throws', async () => {
    updateExpiredContracts.mockRejectedValue(new Error('db down'));
    await expect(scheduler.runNow()).resolves.toEqual({ success: false, error: 'db down' });
  });
});
