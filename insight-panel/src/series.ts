import { DataFrame, FieldType, getFieldDisplayName } from '@grafana/data';

/** One numeric series extracted from a Grafana data frame, ready to be drawn. */
export interface Series {
  /** Display name (respects Grafana's field display-name rules). */
  name: string;
  /** Epoch milliseconds, sorted ascending. */
  times: number[];
  /** Values aligned with `times`; null marks a gap. */
  values: Array<number | null>;
  /** Grafana unit id from field config, e.g. "percent". */
  unit?: string;
  decimals?: number;
}

export interface SeriesStats {
  min: number;
  max: number;
  mean: number;
  last: number;
  count: number;
}

const toNumberOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined) {
    return null;
  }
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Turns the panel's data frames into plain series.
 * Every numeric field of a frame that also has a time field becomes one series.
 */
export function extractSeries(frames: DataFrame[]): Series[] {
  const out: Series[] = [];
  for (const frame of frames) {
    const timeField = frame.fields.find((f) => f.type === FieldType.time);
    if (!timeField) {
      continue;
    }
    const rawTimes = Array.from(timeField.values as ArrayLike<unknown>, (t) => toNumberOrNull(t));
    for (const field of frame.fields) {
      if (field.type !== FieldType.number) {
        continue;
      }
      const rawValues = Array.from(field.values as ArrayLike<unknown>, toNumberOrNull);
      const points: Array<[number, number | null]> = [];
      rawTimes.forEach((t, i) => {
        if (t !== null) {
          points.push([t, rawValues[i] ?? null]);
        }
      });
      points.sort((a, b) => a[0] - b[0]);
      out.push({
        name: getFieldDisplayName(field, frame, frames),
        times: points.map((p) => p[0]),
        values: points.map((p) => p[1]),
        unit: field.config?.unit,
        decimals: field.config?.decimals ?? undefined,
      });
    }
  }
  return out;
}

export function seriesStats(values: Array<number | null>): SeriesStats | undefined {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;
  let last = NaN;
  for (const v of values) {
    if (v === null) {
      continue;
    }
    min = Math.min(min, v);
    max = Math.max(max, v);
    sum += v;
    count++;
    last = v;
  }
  if (count === 0) {
    return undefined;
  }
  return { min, max, mean: sum / count, last, count };
}

/** Index of the time closest to `t` (times must be sorted ascending). */
export function nearestIndex(times: number[], t: number): number {
  if (times.length === 0) {
    return -1;
  }
  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.abs(times[lo] - t) <= Math.abs(times[hi] - t) ? lo : hi;
}
