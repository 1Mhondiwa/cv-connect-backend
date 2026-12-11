jest.mock('../config/database', () => ({ query: jest.fn() }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), error: jest.fn(), debug: jest.fn(), warn: jest.fn() }));

const db = require('../config/database');
const { syncCVDataWithProfile } = require('../utils/profileSync');

describe('syncCVDataWithProfile', () => {
  beforeEach(() => jest.clearAllMocks());

  it('updates only the fields present in the parsed CV', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ freelancer_id: 4, first_name: null, last_name: null }] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await syncCVDataWithProfile(4, { first_name: 'Tapiwanashe', last_name: 'Mhondiwa', phone: ' +2768 ' });

    expect(result).toMatchObject({ success: true, updatedFields: 3 });
    const [sql, values] = db.query.mock.calls[1];
    expect(sql).toMatch(/UPDATE "Freelancer"/);
    expect(sql).toMatch(/first_name = \$1/);
    expect(sql).toMatch(/last_name = \$2/);
    expect(sql).toMatch(/phone = \$3/);
    expect(values).toEqual(['Tapiwanashe', 'Mhondiwa', '+2768', 4]);
  });

  it('skips fields that already match the profile', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ first_name: 'Tapiwanashe', last_name: 'Mhondiwa' }] });

    const result = await syncCVDataWithProfile(4, { first_name: 'Tapiwanashe', last_name: 'Mhondiwa' });

    expect(result).toMatchObject({ success: true, updatedFields: 0 });
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('overwrites matching fields when forceUpdate is set', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const result = await syncCVDataWithProfile(4, { first_name: 'Tapiwanashe' }, true);

    expect(result.updatedFields).toBe(1);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][0]).toMatch(/UPDATE "Freelancer"/);
  });

  it('parses years_experience as a number', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ years_experience: 0 }] })
      .mockResolvedValueOnce({ rows: [] });

    await syncCVDataWithProfile(4, { years_experience: '4' });

    expect(db.query.mock.calls[1][1]).toContain(4);
  });

  it('returns a failure object instead of throwing when the database errors', async () => {
    db.query.mockRejectedValueOnce(new Error('connection lost'));

    const result = await syncCVDataWithProfile(4, { first_name: 'Tapiwanashe' });

    expect(result).toEqual({ success: false, error: 'connection lost', message: 'Failed to sync CV data' });
  });
});
