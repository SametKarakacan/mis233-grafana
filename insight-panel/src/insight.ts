import { forecast, ForecastResult } from './ai/forecaster';
import { Series } from './series';

export interface Insight {
  name: string;
  unit?: string;
  decimals?: number;
  last: number;
  /** Relative change of the last value vs. the mean of the series (fraction). */
  vsMean: number;
  /** Relative change from the last value to the end of the forecast (fraction). */
  forecastChange?: number;
  forecastEnd?: number;
  forecastHalfWidth?: number;
  anomalies: number;
  lastAnomaly?: number;
  quality?: number;
  failure?: string;
  /** Last ≤ 60 values for the sparkline. */
  recent: number[];
}

/** Runs the shared in-browser forecaster on one series and condenses it into KPI numbers. */
export function buildInsight(s: Series, horizon: number, sensitivity: number): Insight | undefined {
  const values = s.values.filter((v): v is number => v !== null);
  if (values.length === 0) {
    return undefined;
  }
  const last = values[values.length - 1];
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const base: Insight = {
    name: s.name,
    unit: s.unit,
    decimals: s.decimals,
    last,
    vsMean: mean !== 0 ? (last - mean) / Math.abs(mean) : 0,
    anomalies: 0,
    recent: values.slice(-60),
  };
  const r = forecast(s.times, s.values, { horizon, sensitivity });
  if (!r.ok) {
    return { ...base, failure: r.reason };
  }
  return withForecast(base, r, s.times);
}

function withForecast(base: Insight, r: ForecastResult, times: number[]): Insight {
  const h = r.mean.length - 1;
  const end = r.mean[h];
  return {
    ...base,
    forecastEnd: end,
    forecastHalfWidth: (r.upper[h] - r.lower[h]) / 2,
    forecastChange: base.last !== 0 ? (end - base.last) / Math.abs(base.last) : 0,
    anomalies: r.anomalies.length,
    lastAnomaly: r.anomalies.length ? times[r.anomalies[r.anomalies.length - 1]] : undefined,
    quality: r.improvement,
  };
}
