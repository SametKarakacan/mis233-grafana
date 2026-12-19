import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from './server.js';
import { sample, noise } from './signals.js';

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

test('noise is deterministic and bounded', () => {
  assert.equal(noise(42), noise(42));
  for (let i = 0; i < 1000; i++) {
    const n = noise(i);
    assert.ok(n >= -0.5 && n < 0.5);
  }
});

test('sampling is aligned and repeatable', () => {
  const a = sample('cpu', 1_000_500, 1_010_000, 1000);
  const b = sample('cpu', 1_000_500, 1_010_000, 1000);
  assert.deepEqual(a, b);
  assert.equal(a[0][0], 1_001_000);
});

test('health endpoint', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'ok');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});

test('series as JSON and CSV', async () => {
  const to = 1_700_000_000_000;
  const from = to - 600_000;
  const json = await (await fetch(`${base}/api/series?metric=temperature&from=${from}&to=${to}&points=60`)).json();
  assert.equal(json.unit, 'celsius');
  assert.equal(json.points.length, 61);
  const csv = await (await fetch(`${base}/api/series?metric=temperature&from=${from}&to=${to}&points=60&format=csv`)).text();
  assert.match(csv, /^time,value\n\d{4}-/);
});

test('errors are explained', async () => {
  const r = await fetch(`${base}/api/series?metric=nope`);
  assert.equal(r.status, 404);
  assert.match((await r.json()).error, /Unknown metric/);
  const r2 = await fetch(`${base}/api/series?metric=cpu&from=10&to=5`);
  assert.equal(r2.status, 400);
});

test('websocket sends a snapshot then live points', async () => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/live?metric=cpu&interval=250`);
  const messages = [];
  await new Promise((resolve, reject) => {
    ws.on('message', (m) => {
      messages.push(JSON.parse(m.toString()));
      if (messages.length >= 3) {
        resolve();
      }
    });
    ws.on('error', reject);
  });
  ws.close();
  assert.equal(messages[0].type, 'snapshot');
  assert.ok(messages[0].points.length > 10);
  assert.equal(messages[1].type, 'point');
  assert.ok(messages[2].time > messages[1].time);
});
