import { ForecastResult } from './forecaster';

export type Formatter = (v: number) => string;

/**
 * Turns a forecast into one short, plain-language sentence for the panel footer.
 * Kept deterministic and template-based so it never invents numbers.
 */
export function describeForecast(
  result: ForecastResult,
  lastValue: number,
  format: Formatter,
  formatTime: (t: number) => string,
  anomalyTimes: number[]
): string {
  const end = result.mean[result.mean.length - 1];
  const change = end - lastValue;
  const pct = lastValue !== 0 ? (change / Math.abs(lastValue)) * 100 : 0;
  const arrow = Math.abs(pct) < 1 ? '→' : change > 0 ? '↗' : '↘';
  const trend = `${arrow} next ${result.mean.length} steps: ${format(end)} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;

  const quality =
    result.improvement > 0
      ? `beats naive baseline by ${(result.improvement * 100).toFixed(0)}%`
      : `no better than naive baseline (${(result.improvement * 100).toFixed(0)}%)`;

  let anomalies = 'no anomalies';
  if (anomalyTimes.length > 0) {
    const lastAnomaly = anomalyTimes[anomalyTimes.length - 1];
    anomalies = `${anomalyTimes.length} anomal${anomalyTimes.length === 1 ? 'y' : 'ies'}, last at ${formatTime(lastAnomaly)}`;
  }
  return `AI ${trend} · ${quality} · ${anomalies}`;
}
