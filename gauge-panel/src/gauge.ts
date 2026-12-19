import { Reducer } from './types';

/** Gauge sweep: 240° arc, opening at the bottom. */
export const START_ANGLE = -210;
export const SWEEP = 240;

export function reduce(values: Array<number | null>, reducer: Reducer): number | undefined {
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length === 0) {
    return undefined;
  }
  switch (reducer) {
    case 'mean':
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    case 'max':
      return Math.max(...xs);
    case 'min':
      return Math.min(...xs);
    default:
      return xs[xs.length - 1];
  }
}

/** Position of a value on the gauge, clamped to [0, 1]. */
export function fraction(value: number, min: number, max: number): number {
  if (max <= min) {
    return 0;
  }
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

export type Level = 'ok' | 'warning' | 'critical';

export function level(value: number, warning: number, critical: number): Level {
  return value >= critical ? 'critical' : value >= warning ? 'warning' : 'ok';
}

const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

/** SVG arc path from fraction f0 to f1 of the gauge sweep. */
export function arcPath(cx: number, cy: number, r: number, f0: number, f1: number): string {
  const a0 = START_ANGLE + SWEEP * f0;
  const a1 = START_ANGLE + SWEEP * f1;
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}
