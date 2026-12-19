import { FieldType } from '@grafana/data';
import {
  applyTransform,
  mockPoints,
  movingAverage,
  parseCsv,
  parseSeriesJson,
  rate,
  seriesName,
  toFrame,
} from './transform';
import { LiveQuery } from './types';

const q = (p: Partial<LiveQuery> = {}): LiveQuery => ({ refId: 'A', mode: 'rest', metric: 'cpu', ...p });

describe('transform', () => {
  it('parses CSV with ISO or epoch times and empty values', () => {
    const csv = 'time,value\n2026-01-01T00:00:00.000Z,1.5\n1767225601000,\n';
    expect(parseCsv(csv)).toEqual([
      [Date.parse('2026-01-01T00:00:00.000Z'), 1.5],
      [1767225601000, null],
    ]);
    expect(() => parseCsv('a,b\n1,2')).toThrow(/time.*value/);
  });

  it('validates JSON responses', () => {
    expect(parseSeriesJson({ metric: 'cpu', unit: 'percent', points: [[1, 2]] }).points).toEqual([[1, 2]]);
    expect(() => parseSeriesJson({ nope: true })).toThrow(/points/);
  });

  it('computes a trailing moving average skipping nulls', () => {
    expect(
      movingAverage(
        [
          [0, 2],
          [1, null],
          [2, 4],
          [3, 6],
        ],
        2
      )
    ).toEqual([
      [0, 2],
      [1, 2],
      [2, 4],
      [3, 5],
    ]);
  });

  it('computes a per-second rate', () => {
    expect(
      rate([
        [0, 0],
        [1000, 5],
        [2000, null],
        [3000, 1],
      ])
    ).toEqual([
      [0, null],
      [1000, 5],
      [2000, null],
      [3000, null],
    ]);
    expect(applyTransform([[0, 1]], 'none')).toEqual([[0, 1]]);
  });

  it('names series from alias or transform', () => {
    expect(seriesName(q())).toBe('cpu');
    expect(seriesName(q({ transform: 'movingAverage', window: 3 }))).toBe('cpu (avg 3)');
    expect(seriesName(q({ alias: 'CPU %' }))).toBe('CPU %');
  });

  it('builds a time series frame with unit and table hint', () => {
    const frame = toFrame(
      q({ format: 'table' }),
      [
        [1, 2],
        [3, 4],
      ],
      'percent'
    );
    expect(frame.refId).toBe('A');
    expect(frame.fields[0].type).toBe(FieldType.time);
    expect(frame.fields[1].config.unit).toBe('percent');
    expect(frame.fields[1].values).toEqual([2, 4]);
    expect(frame.meta?.preferredVisualisationType).toBe('table');
  });

  it('generates deterministic mock data', () => {
    const a = mockPoints('cpu', 0, 1000, 11);
    expect(a).toHaveLength(11);
    expect(a[10][0]).toBe(1000);
    expect(mockPoints('cpu', 0, 1000, 11)).toEqual(a);
  });
});
