import { createDataFrame, DataFrame, FieldType } from '@grafana/data';
import { LiveQuery, SeriesResponse, Transform } from './types';

export type Point = [number, number | null];

/** Parses the CSV returned by the API (header "time,value"; time as ISO string or epoch ms). */
export function parseCsv(text: string): Point[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0 || lines[0] === '') {
    return [];
  }
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const ti = header.indexOf('time');
  const vi = header.indexOf('value');
  if (ti < 0 || vi < 0) {
    throw new Error('CSV must have "time" and "value" columns');
  }
  const out: Point[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length <= Math.max(ti, vi)) {
      continue;
    }
    const rawT = cols[ti].trim();
    const t = /^\d+$/.test(rawT) ? Number(rawT) : Date.parse(rawT);
    const rawV = cols[vi].trim();
    const v = rawV === '' ? null : Number(rawV);
    if (Number.isFinite(t)) {
      out.push([t, v !== null && Number.isFinite(v) ? v : null]);
    }
  }
  return out;
}

/** Validates the JSON body of /api/series. */
export function parseSeriesJson(body: unknown): SeriesResponse {
  const b = body as Partial<SeriesResponse> | null;
  if (!b || !Array.isArray(b.points)) {
    throw new Error('Unexpected response: expected an object with a "points" array');
  }
  return { metric: String(b.metric ?? ''), unit: b.unit, points: b.points };
}

/** Trailing moving average that ignores nulls. */
export function movingAverage(points: Point[], window: number): Point[] {
  const w = Math.max(1, Math.round(window));
  return points.map(([t], i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - w + 1); j <= i; j++) {
      const v = points[j][1];
      if (v !== null) {
        sum += v;
        n++;
      }
    }
    return [t, n ? sum / n : null];
  });
}

/** Per-second rate of change. */
export function rate(points: Point[]): Point[] {
  return points.map(([t, v], i) => {
    if (i === 0 || v === null) {
      return [t, null];
    }
    const [pt, pv] = points[i - 1];
    return [t, pv === null || t === pt ? null : ((v - pv) / (t - pt)) * 1000];
  });
}

export function applyTransform(points: Point[], transform: Transform | undefined, window = 5): Point[] {
  switch (transform) {
    case 'movingAverage':
      return movingAverage(points, window);
    case 'rate':
      return rate(points);
    default:
      return points;
  }
}

export function seriesName(query: LiveQuery): string {
  if (query.alias) {
    return query.alias;
  }
  const suffix =
    query.transform === 'movingAverage' ? ` (avg ${query.window ?? 5})` : query.transform === 'rate' ? ' (rate/s)' : '';
  return `${query.metric}${suffix}`;
}

/** Builds the Grafana data frame for a query result. */
export function toFrame(query: LiveQuery, points: Point[], unit?: string): DataFrame {
  const name = seriesName(query);
  const unitForField = query.transform === 'rate' ? undefined : unit;
  return createDataFrame({
    refId: query.refId,
    name,
    meta: query.format === 'table' ? { preferredVisualisationType: 'table' } : undefined,
    fields: [
      { name: 'time', type: FieldType.time, values: points.map((p) => p[0]) },
      {
        name,
        type: FieldType.number,
        values: points.map((p) => p[1]),
        config: { unit: unitForField, displayNameFromDS: name },
      },
    ],
  });
}

/** Browser-side generator used by "mock" mode (no server needed). */
export function mockPoints(metric: string, from: number, to: number, count: number): Point[] {
  const n = Math.max(2, Math.min(5000, Math.round(count)));
  const step = (to - from) / (n - 1);
  let seed = [...metric].reduce((a, c) => a + c.charCodeAt(0), 0);
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  return Array.from({ length: n }, (_, i) => {
    const t = Math.round(from + i * step);
    return [t, Math.round((50 + 20 * Math.sin(i / 12) + rand() * 8) * 100) / 100];
  });
}
