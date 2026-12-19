/**
 * MIS 233 demo metrics server — developed by Samet Kaan Karakaçan.
 *
 *   GET  /api/health                         → {"status":"ok"}
 *   GET  /api/metrics                        → list of metrics
 *   GET  /api/series?metric=cpu&from=&to=&points=300[&format=csv]
 *                                            → history as JSON {metric, unit, points:[[t,v]...]} or CSV
 *   WS   /live?metric=cpu&interval=1000      → {"type":"snapshot", points} once, then {"type":"point", time, value}
 *
 * The Grafana data source plugin "sametkarakacan-live-datasource" talks to this server
 * directly from the browser, so every response carries permissive CORS headers.
 */
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { METRICS, isMetric, sample } from './signals.js';

const PORT = Number(process.env.PORT ?? 8080);
const MAX_POINTS = 5000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, ...cors });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function parseRange(params) {
  const now = Date.now();
  const to = Number(params.get('to') ?? now);
  const from = Number(params.get('from') ?? to - 60 * 60 * 1000);
  const points = Math.min(MAX_POINTS, Math.max(2, Number(params.get('points') ?? 300)));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    return { error: '"from" must be a number smaller than "to" (epoch milliseconds)' };
  }
  if (!Number.isFinite(points)) {
    return { error: '"points" must be a number' };
  }
  // Steps are whole seconds so values line up with the live stream.
  const step = Math.max(1000, Math.round((to - from) / points / 1000) * 1000);
  return { from, to, step };
}

export function handleHttp(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.method !== 'GET') {
    return send(res, 405, { error: 'Only GET is supported' });
  }
  switch (url.pathname) {
    case '/':
    case '/api/health':
      return send(res, 200, { status: 'ok', service: 'mis233-ws-server', time: Date.now() });
    case '/api/metrics':
      return send(
        res,
        200,
        Object.entries(METRICS).map(([name, m]) => ({ name, unit: m.unit, description: m.description }))
      );
    case '/api/series': {
      const metric = url.searchParams.get('metric') ?? '';
      if (!isMetric(metric)) {
        return send(res, 404, { error: `Unknown metric "${metric}". Try one of: ${Object.keys(METRICS).join(', ')}` });
      }
      const range = parseRange(url.searchParams);
      if (range.error) {
        return send(res, 400, { error: range.error });
      }
      const points = sample(metric, range.from, range.to, range.step);
      if (url.searchParams.get('format') === 'csv') {
        const csv = 'time,value\n' + points.map(([t, v]) => `${new Date(t).toISOString()},${v}`).join('\n') + '\n';
        return send(res, 200, csv, 'text/csv; charset=utf-8');
      }
      return send(res, 200, { metric, unit: METRICS[metric].unit, step: range.step, points });
    }
    default:
      return send(res, 404, { error: `No route for ${url.pathname}` });
  }
}

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/live' });
  wss.on('connection', (socket, req) => {
    const url = new URL(req.url ?? '/live', 'http://localhost');
    const metric = url.searchParams.get('metric') ?? 'cpu';
    if (!isMetric(metric)) {
      socket.send(JSON.stringify({ type: 'error', error: `Unknown metric "${metric}"` }));
      socket.close(1008, 'unknown metric');
      return;
    }
    const interval = Math.min(10_000, Math.max(250, Number(url.searchParams.get('interval') ?? 1000) || 1000));
    const now = Math.floor(Date.now() / interval) * interval;
    // Back-fill the last 2 minutes so the chart is not empty on connect.
    socket.send(
      JSON.stringify({ type: 'snapshot', metric, unit: METRICS[metric].unit, points: sample(metric, now - 120_000, now, interval) })
    );
    let next = now + interval;
    const timer = setInterval(() => {
      while (next <= Date.now()) {
        const value = Math.round(METRICS[metric].value(next) * 100) / 100;
        socket.send(JSON.stringify({ type: 'point', metric, time: next, value }));
        next += interval;
      }
    }, Math.min(interval, 250));
    socket.on('close', () => clearInterval(timer));
    socket.on('error', () => clearInterval(timer));
  });
  return wss;
}

export function createServer() {
  const server = http.createServer(handleHttp);
  attachWebSocket(server);
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => {
    console.log(`mis233-ws-server listening on http://localhost:${PORT} (WebSocket: ws://localhost:${PORT}/live)`);
  });
}
