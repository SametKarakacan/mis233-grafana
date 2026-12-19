import { useEffect, useRef, useState } from 'react';
import { Series } from '../lib/series';
import { forecast, ForecastResult } from './forecaster';

export interface ForecastState {
  result?: ForecastResult;
  failure?: string;
  busy: boolean;
}

/** Live (streaming) data changes every second; retraining is throttled to this interval. */
const MIN_INTERVAL_MS = 4000;

const signature = (s: Series, horizon: number, sensitivity: number) => {
  const n = s.values.length;
  return [s.name, n, s.times[0], s.times[n - 1], s.values[n - 1], horizon, sensitivity].join('|');
};

/**
 * Runs the in-browser forecaster on a series, off the render path and throttled,
 * so streaming panels stay responsive.
 */
export function useForecast(series: Series | undefined, horizon: number, sensitivity: number): ForecastState {
  const [done, setDone] = useState<{ sig: string; result?: ForecastResult; failure?: string }>({ sig: '' });
  const lastRun = useRef(0);

  const sig = series ? signature(series, horizon, sensitivity) : '';

  useEffect(() => {
    if (!series) {
      return;
    }
    const wait = Math.max(16, lastRun.current + MIN_INTERVAL_MS - Date.now());
    const timer = setTimeout(() => {
      lastRun.current = Date.now();
      try {
        const out = forecast(series.times, series.values, { horizon, sensitivity });
        setDone(out.ok ? { sig, result: out } : { sig, failure: out.reason });
      } catch (e) {
        setDone({ sig, failure: e instanceof Error ? e.message : String(e) });
      }
    }, wait);
    return () => clearTimeout(timer);
    // `sig` captures every input that matters; `series` itself changes identity on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (!series) {
    return { busy: false };
  }
  // While a newer result is pending, keep showing the previous one (avoids flicker on live data).
  return { result: done.result, failure: done.failure, busy: done.sig !== sig };
}
