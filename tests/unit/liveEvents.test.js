const EventEmitter = require('events');

const clients = [];
class FakeClient extends EventEmitter {
  constructor(config) {
    super();
    this.config = config;
    this.queries = [];
    this.ended = false;
    clients.push(this);
  }

  async connect() {}
  async end() { this.ended = true; }
  async query(sql, params) {
    this.queries.push([sql, params]);
    if (sql.startsWith('SELECT')) {
      const event = FakeClient.events[params[0]];
      return { rows: event ? [event] : [] };
    }
    return { rows: [] };
  }
}
FakeClient.events = {};

const pg = require('pg');
const originalClient = pg.Client;
pg.Client = FakeClient;
const db = require('../../src/config/database');
const { emitTo, emitToUsers, listen, userRoom } = require('../../src/services/liveEvents');

afterEach(() => {
  FakeClient.events = {};
  clients.length = 0;
  jest.restoreAllMocks();
});

afterAll(() => {
  pg.Client = originalClient;
});

describe('live events', () => {
  it('sends each user room once, and a failed database write does not throw', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const query = jest.spyOn(db, 'query').mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline'));

    await emitToUsers([7, 7, 9], 'message', { id: 4 });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('INSERT INTO live_events'), [[userRoom(7), userRoom(9)], 'message', '{"id":4}']);

    await expect(emitTo(['user_7'], 'ping', {})).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Could not send ping'));
  });

  it('delivers notifications in order and reports a lost connection once', async () => {
    const delivered = [];
    const onLost = jest.fn();
    FakeClient.events = {
      1: { rooms: ['user_7'], event: 'message', data: { id: 1 } },
      2: { rooms: ['user_9'], event: 'message', data: { id: 2 } },
    };

    const stop = await listen((event) => delivered.push(event), onLost);
    const client = clients[0];
    expect(client.config).toBe(db.directConnection);
    expect(client.queries[0][0]).toBe('LISTEN live_events');

    client.emit('notification', { payload: '1' });
    client.emit('notification', { payload: '2' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(delivered.map((event) => event.data.id)).toEqual([1, 2]);

    client.emit('error', new Error('connection lost'));
    client.emit('end');
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(client.ended).toBe(true);

    await stop();
  });

  it('stops without reporting a loss when the server shuts down', async () => {
    const onLost = jest.fn();
    const stop = await listen(jest.fn(), onLost);
    await stop();
    expect(clients[0].ended).toBe(true);
    expect(onLost).not.toHaveBeenCalled();
  });
});
