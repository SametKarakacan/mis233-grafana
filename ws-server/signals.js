/**
 * Deterministic demo signals.
 *
 * Every value is a pure function of (metric, timestamp), so the REST history and
 * the WebSocket live stream always agree, and the same time always returns the
 * same value. Each metric has a known pattern plus injected incidents, which gives
 * the panel's AI anomaly detector something real to find.
 */

const TAU = Math.PI * 2;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Deterministic pseudo-noise in [-0.5, 0.5) for an integer key. */
export function noise(key) {
  let x = Math.imul(key ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296 - 0.5;
}

const sec = (t) => Math.floor(t / SECOND);
/** Noise changes every 250 ms so fast live streams are smooth, not stair-stepped. */
const tick = (t) => Math.floor(t / 250);

export const METRICS = {
  cpu: {
    unit: 'percent',
    description: 'CPU usage: 10-minute load cycle, noise, and a short spike every 7 minutes',
    value: (t) => {
      const s = sec(t);
      const spike = s % 420 === 0 || s % 420 === 1 ? 30 : 0;
      return Math.min(100, 55 + 18 * Math.sin((TAU * t) / (10 * MINUTE)) + noise(tick(t)) * 6 + spike);
    },
  },
  temperature: {
    unit: 'celsius',
    description: 'Server room temperature: slow 30-minute wave with small noise',
    value: (t) => 40 + 6 * Math.cos((TAU * t) / (30 * MINUTE)) + noise(tick(t) + 77) * 1.5,
  },
  requests: {
    unit: 'reqps',
    description: 'HTTP requests/s: 20-minute traffic wave; a 15-second outage every 13 minutes',
    value: (t) => {
      const s = sec(t);
      if (s % 780 < 15) {
        return 0;
      }
      return Math.max(0, 220 + 120 * Math.sin((TAU * t) / (20 * MINUTE)) + noise(tick(t) + 991) * 40);
    },
  },
};

export function isMetric(name) {
  return Object.prototype.hasOwnProperty.call(METRICS, name);
}

/**
 * Samples a metric between `from` and `to` (ms) at a fixed step, aligned to the step
 * so repeated calls return identical timestamps.
 */
export function sample(metric, from, to, step) {
  const def = METRICS[metric];
  const start = Math.ceil(from / step) * step;
  const points = [];
  for (let t = start; t <= to; t += step) {
    points.push([t, Math.round(def.value(t) * 100) / 100]);
  }
  return points;
}
