/** A linear mapping from a data domain to a pixel range. */
export interface LinearScale {
  (v: number): number;
  invert: (px: number) => number;
  domain: [number, number];
}

export function linearScale(domain: [number, number], range: [number, number]): LinearScale {
  let [d0, d1] = domain;
  if (d0 === d1) {
    d0 -= 1;
    d1 += 1;
  }
  const [r0, r1] = range;
  const k = (r1 - r0) / (d1 - d0);
  const scale = ((v: number) => r0 + (v - d0) * k) as LinearScale;
  scale.invert = (px: number) => d0 + (px - r0) / k;
  scale.domain = [d0, d1];
  return scale;
}

/** "Nice" tick values (1, 2, 5 × 10^n steps) covering [min, max]. */
export function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || count < 1) {
    return [];
  }
  if (min === max) {
    return [min];
  }
  const rawStep = (max - min) / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;
  const step = (residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1) * magnitude;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  }
  return ticks;
}

/** Pads a [min, max] extent by a fraction of its size on both sides. */
export function padExtent(min: number, max: number, fraction = 0.08): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [0, 1];
  }
  const span = max - min || Math.abs(max) || 1;
  return [min - span * fraction, max + span * fraction];
}

/** SVG path for a polyline that breaks at null values. */
export function linePath(xs: number[], ys: Array<number | null>): string {
  let d = '';
  let drawing = false;
  for (let i = 0; i < xs.length; i++) {
    const y = ys[i];
    if (y === null || !Number.isFinite(y)) {
      drawing = false;
      continue;
    }
    d += `${drawing ? 'L' : 'M'}${xs[i].toFixed(1)},${y.toFixed(1)}`;
    drawing = true;
  }
  return d;
}

/** SVG path for an area between a polyline and a baseline (gaps split the area). */
export function areaPath(xs: number[], ys: Array<number | null>, baseline: number): string {
  let d = '';
  let segment: Array<[number, number]> = [];
  const flush = () => {
    if (segment.length > 1) {
      d += `M${segment[0][0].toFixed(1)},${baseline.toFixed(1)}`;
      for (const [x, y] of segment) {
        d += `L${x.toFixed(1)},${y.toFixed(1)}`;
      }
      d += `L${segment[segment.length - 1][0].toFixed(1)},${baseline.toFixed(1)}Z`;
    }
    segment = [];
  };
  for (let i = 0; i < xs.length; i++) {
    const y = ys[i];
    if (y === null || !Number.isFinite(y)) {
      flush();
    } else {
      segment.push([xs[i], y]);
    }
  }
  flush();
  return d;
}
