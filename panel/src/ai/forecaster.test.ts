import { fillGaps, forecast, medianStep, mulberry32 } from './forecaster';
import { describeForecast } from './insight';

const makeSeries = (n: number, spikeAt?: number) => {
  const rand = mulberry32(7);
  const times: number[] = [];
  const values: Array<number | null> = [];
  for (let i = 0; i < n; i++) {
    times.push(i * 10_000);
    values.push(50 + 20 * Math.sin(i / 15) + (rand() - 0.5) * 4 + (i === spikeAt ? 40 : 0));
  }
  return { times, values };
};

describe('forecaster', () => {
  it('fills gaps by interpolation', () => {
    expect(fillGaps([null, 1, null, 3, null])).toEqual([1, 1, 2, 3, 3]);
    expect(fillGaps([null, null])).toBeUndefined();
  });

  it('computes the median time step', () => {
    expect(medianStep([0, 10, 20, 50])).toBe(10);
  });

  it('refuses series that are too short', () => {
    const r = forecast([0, 1, 2], [1, 2, 3], { horizon: 5, sensitivity: 3 });
    expect(r.ok).toBe(false);
  });

  it('beats the naive baseline on a noisy sine and forecasts the horizon', () => {
    const { times, values } = makeSeries(300);
    const r = forecast(times, values, { horizon: 20, sensitivity: 3.5 });
    if (!r.ok) {
      throw new Error(r.reason);
    }
    expect(r.mean).toHaveLength(20);
    expect(r.times[0]).toBe(times[times.length - 1] + 10_000);
    expect(r.modelMae).toBeLessThan(r.naiveMae);
    r.mean.forEach((m, i) => {
      expect(r.lower[i]).toBeLessThanOrEqual(m);
      expect(r.upper[i]).toBeGreaterThanOrEqual(m);
    });
    // forecast stays in a plausible range (no run-away drift)
    expect(Math.max(...r.mean)).toBeLessThan(110);
    expect(Math.min(...r.mean)).toBeGreaterThan(-10);
  });

  it('flags an injected spike as an anomaly', () => {
    const { times, values } = makeSeries(300, 200);
    const r = forecast(times, values, { horizon: 10, sensitivity: 3.5 });
    if (!r.ok) {
      throw new Error(r.reason);
    }
    expect(r.anomalies).toContain(200);
  });

  it('is deterministic for a fixed seed', () => {
    const { times, values } = makeSeries(150);
    const a = forecast(times, values, { horizon: 5, sensitivity: 3.5, seed: 1 });
    const b = forecast(times, values, { horizon: 5, sensitivity: 3.5, seed: 1 });
    expect(a.ok && b.ok && a.mean).toEqual(b.ok && b.mean);
  });

  it('describes the forecast in one sentence', () => {
    const { times, values } = makeSeries(200);
    const r = forecast(times, values, { horizon: 10, sensitivity: 3.5 });
    if (!r.ok) {
      throw new Error(r.reason);
    }
    const text = describeForecast(r, values[values.length - 1] as number, (v) => v.toFixed(1), String, []);
    expect(text).toMatch(/^AI .* next 10 steps/);
    expect(text).toContain('no anomalies');
  });
});
