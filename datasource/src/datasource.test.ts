import { dateTime, DataQueryRequest, DataQueryResponse, LoadingState } from '@grafana/data';
import { firstValueFrom, lastValueFrom, toArray } from 'rxjs';
import { DataSource } from './datasource';
import { LiveQuery } from './types';

jest.mock('@grafana/runtime', () => ({
  getTemplateSrv: () => ({ replace: (s: string) => (s ?? '').replace('$metric', 'temperature') }),
}));

const ds = new DataSource({
  id: 1,
  uid: 'x',
  type: 'sametkarakacan-live-datasource',
  name: 'Live',
  jsonData: { apiUrl: 'http://api.test/', wsUrl: 'ws://api.test/live' },
  meta: {} as any,
  readOnly: false,
  access: 'direct',
} as any);

const request = (targets: Array<Partial<LiveQuery>>): DataQueryRequest<LiveQuery> =>
  ({
    requestId: 'r',
    targets: targets.map((t, i) => ({ refId: String.fromCharCode(65 + i), metric: 'cpu', ...t })),
    range: { from: dateTime(1_000_000), to: dateTime(1_060_000), raw: { from: '', to: '' } },
    scopedVars: {},
  }) as any;

const mockFetch = (impl: (url: string) => { status?: number; body: unknown; text?: string }) => {
  (global as any).fetch = jest.fn(async (url: string) => {
    const r = impl(url);
    return {
      ok: (r.status ?? 200) < 400,
      status: r.status ?? 200,
      statusText: 'x',
      json: async () => r.body,
      text: async () => r.text ?? '',
    };
  });
};

describe('DataSource', () => {
  it('uses the configured URL without trailing slash', () => {
    expect(ds.apiUrl).toBe('http://api.test');
  });

  it('fetches REST history with the dashboard range and applies variables', async () => {
    mockFetch(() => ({
      body: {
        metric: 'temperature',
        unit: 'celsius',
        points: [
          [1_000_000, 40],
          [1_030_000, 41],
        ],
      },
    }));
    const res: DataQueryResponse = await firstValueFrom(ds.query(request([{ metric: '$metric', points: 50 }])));
    const url = (global.fetch as jest.Mock).mock.calls[0][0] as string;
    expect(url).toContain('metric=temperature');
    expect(url).toContain('from=1000000');
    expect(url).toContain('points=50');
    expect(res.data[0].fields[1].values).toEqual([40, 41]);
    expect(res.data[0].fields[1].config.unit).toBe('celsius');
  });

  it('parses CSV mode', async () => {
    mockFetch((url) =>
      url.includes('/api/metrics')
        ? { body: [{ name: 'cpu', unit: 'percent' }] }
        : { body: null, text: 'time,value\n1000000,1\n1001000,2\n' }
    );
    const res = await firstValueFrom(ds.query(request([{ mode: 'csv' }])));
    expect(res.data[0].fields[1].values).toEqual([1, 2]);
  });

  it('works offline in mock mode', async () => {
    (global as any).fetch = jest.fn();
    const res = await firstValueFrom(ds.query(request([{ mode: 'mock', points: 20 }])));
    expect(res.data[0].length).toBe(20);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('turns API errors into a readable panel error', async () => {
    mockFetch(() => ({ status: 404, body: { error: 'Unknown metric "x"' } }));
    const res = await firstValueFrom(ds.query(request([{ metric: 'x' }])));
    expect(res.state).toBe(LoadingState.Error);
    expect(res.errors?.[0]?.message).toBe('API error 404: Unknown metric "x"');
  });

  it('explains an unreachable server', async () => {
    (global as any).fetch = jest.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const res = await firstValueFrom(ds.query(request([{}])));
    expect(res.errors?.[0]?.message).toMatch(/Cannot reach http:\/\/api.test .*ws-server/);
  });

  it('merges several targets', async () => {
    mockFetch(() => ({ body: { metric: 'cpu', points: [[1_000_000, 1]] } }));
    const all = await lastValueFrom(ds.query(request([{}, { mode: 'mock' }])).pipe(toArray()));
    expect(all.map((r) => r.key).sort()).toEqual(['r-A', 'r-B']);
  });

  it('streams WebSocket points into a frame', async () => {
    const sockets: any[] = [];
    (global as any).WebSocket = class {
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
      onerror?: () => void;
      onclose?: ((e: { code: number }) => void) | null;
      constructor(public url: string) {
        sockets.push(this);
      }
      close() {}
    };
    const updates: DataQueryResponse[] = [];
    const sub = ds
      .query(request([{ mode: 'live', transform: 'movingAverage', window: 2 }]))
      .subscribe((r) => updates.push(r));
    const s = sockets[0];
    expect(s.url).toBe('ws://api.test/live?metric=cpu&interval=1000');
    s.onopen();
    s.onmessage({
      data: JSON.stringify({
        type: 'snapshot',
        metric: 'cpu',
        unit: 'percent',
        points: [
          [1, 10],
          [2, 20],
        ],
      }),
    });
    s.onmessage({ data: JSON.stringify({ type: 'point', metric: 'cpu', time: 3, value: 40 }) });
    sub.unsubscribe();
    const frame = updates[updates.length - 1].data[0];
    expect(updates[0].state).toBe(LoadingState.Streaming);
    expect(Array.from(frame.fields[1].values)).toEqual([10, 15, 30]);
    expect(frame.fields[1].config.unit).toBe('percent');
  });

  it('reports a failed WebSocket connection', async () => {
    (global as any).WebSocket = class {
      onerror?: () => void;
      constructor() {
        setTimeout(() => this.onerror?.(), 0);
      }
      close() {}
    };
    const res = await firstValueFrom(ds.query(request([{ mode: 'live' }])));
    expect(res.state).toBe(LoadingState.Error);
    expect(res.errors?.[0]?.message).toMatch(/Could not connect/);
  });

  it('tests the connection', async () => {
    mockFetch((url) => (url.endsWith('/api/health') ? { body: { status: 'ok' } } : { body: [{ name: 'cpu' }] }));
    (global as any).WebSocket = class {
      onopen?: () => void;
      constructor() {
        setTimeout(() => this.onopen?.(), 0);
      }
      close() {}
    };
    const fresh = new DataSource({ jsonData: {}, meta: {} } as any);
    const r = await fresh.testDatasource();
    expect(r.status).toBe('success');
    expect(r.message).toContain('cpu');
  });
});
