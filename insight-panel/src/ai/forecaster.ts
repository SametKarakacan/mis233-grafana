/**
 * Client-side "deep ensemble" forecaster.
 *
 * Several tiny autoregressive neural networks (MLPs) are trained directly in the
 * browser on the series the panel receives from Grafana. Nothing leaves the browser.
 *
 *  - Input: the last `lags` normalised values, re-centred on the most recent one
 *    (so the network learns *changes* and starts from the "persistence" baseline),
 *    plus the current normalised level so it can also learn mean reversion.
 *  - Output: the next change; prediction = last value + output.
 *  - Ensemble of K networks with different random seeds. Their disagreement gives
 *    epistemic uncertainty; the spread of in-sample residuals gives aleatoric noise.
 *  - Honest evaluation: before the final fit, the ensemble is trained on the first
 *    80 % and scored one-step-ahead on the last 20 % against the naive
 *    "next = last" baseline. The panel reports both numbers.
 *  - Anomalies: points whose one-step residual has a robust z-score
 *    (median / MAD) above the chosen sensitivity.
 */

export interface ForecastOptions {
  /** Number of future steps to predict. */
  horizon: number;
  /** Robust z-score above which a point is an anomaly. */
  sensitivity: number;
  /** Ensemble size. */
  members?: number;
  /** Input window length (auto-reduced for short series). */
  lags?: number;
  hidden?: number;
  epochs?: number;
  seed?: number;
}

export interface ForecastResult {
  ok: true;
  /** Future timestamps (ms). */
  times: number[];
  mean: number[];
  lower: number[];
  upper: number[];
  /** Indices (into the input series) flagged as anomalies. */
  anomalies: number[];
  /** One-step mean absolute error on the held-out last 20 %. */
  modelMae: number;
  /** Same error for the naive "next value = last value" forecast. */
  naiveMae: number;
  /** Positive when the model beats the naive baseline. */
  improvement: number;
  lags: number;
  members: number;
  trainMs: number;
}

export interface ForecastFailure {
  ok: false;
  reason: string;
}

/** Small, fast, seedable PRNG (mulberry32) so results are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One-hidden-layer tanh MLP trained with Adam. */
export class TinyMlp {
  private readonly w1: Float64Array;
  private readonly b1: Float64Array;
  private readonly w2: Float64Array;
  private b2 = 0;
  // Adam moments
  private readonly m: Float64Array;
  private readonly v: Float64Array;
  private step = 0;
  private readonly h: Float64Array;

  constructor(
    private readonly inputs: number,
    private readonly hidden: number,
    rand: () => number
  ) {
    const scale1 = Math.sqrt(1 / inputs);
    const scale2 = Math.sqrt(1 / hidden);
    this.w1 = Float64Array.from({ length: inputs * hidden }, () => (rand() * 2 - 1) * scale1);
    this.b1 = new Float64Array(hidden);
    this.w2 = Float64Array.from({ length: hidden }, () => (rand() * 2 - 1) * scale2 * 0.1);
    const params = inputs * hidden + hidden + hidden + 1;
    this.m = new Float64Array(params);
    this.v = new Float64Array(params);
    this.h = new Float64Array(hidden);
  }

  predict(x: ArrayLike<number>): number {
    let out = this.b2;
    for (let j = 0; j < this.hidden; j++) {
      let s = this.b1[j];
      const row = j * this.inputs;
      for (let i = 0; i < this.inputs; i++) {
        s += this.w1[row + i] * x[i];
      }
      const a = Math.tanh(s);
      this.h[j] = a;
      out += this.w2[j] * a;
    }
    return out;
  }

  /** One Adam step on a single (x, y) sample with L2 weight decay. */
  trainSample(x: ArrayLike<number>, y: number, lr: number, l2: number): number {
    const pred = this.predict(x);
    const err = pred - y; // d(0.5·err²)/d(pred)
    this.step++;
    const b1 = 0.9;
    const b2 = 0.999;
    const c1 = 1 - Math.pow(b1, this.step);
    const c2 = 1 - Math.pow(b2, this.step);
    let p = 0;
    const update = (grad: number) => {
      this.m[p] = b1 * this.m[p] + (1 - b1) * grad;
      this.v[p] = b2 * this.v[p] + (1 - b2) * grad * grad;
      const delta = (lr * (this.m[p] / c1)) / (Math.sqrt(this.v[p] / c2) + 1e-8);
      p++;
      return delta;
    };
    for (let j = 0; j < this.hidden; j++) {
      const a = this.h[j];
      const gOut = err * this.w2[j];
      const gPre = gOut * (1 - a * a);
      const row = j * this.inputs;
      for (let i = 0; i < this.inputs; i++) {
        this.w1[row + i] -= update(gPre * x[i] + l2 * this.w1[row + i]);
      }
      this.b1[j] -= update(gPre);
      this.w2[j] -= update(err * a + l2 * this.w2[j]);
    }
    this.b2 -= update(err);
    return err * err;
  }
}

/** Linear interpolation over nulls; leading/trailing nulls take the nearest value. */
export function fillGaps(values: Array<number | null>): number[] | undefined {
  const idx: number[] = [];
  values.forEach((v, i) => {
    if (v !== null && Number.isFinite(v)) {
      idx.push(i);
    }
  });
  if (idx.length === 0) {
    return undefined;
  }
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      out[i] = v;
      continue;
    }
    // find neighbours
    let k = 0;
    while (k < idx.length && idx[k] < i) {
      k++;
    }
    const right = idx[k];
    const left = idx[k - 1];
    if (left === undefined) {
      out[i] = values[right] as number;
    } else if (right === undefined) {
      out[i] = values[left] as number;
    } else {
      const t = (i - left) / (right - left);
      out[i] = (values[left] as number) * (1 - t) + (values[right] as number) * t;
    }
  }
  return out;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Builds the re-centred input window ending just before position `t`. */
function window(z: number[], t: number, lags: number, buf: Float64Array): Float64Array {
  const last = z[t - 1];
  for (let i = 0; i < lags; i++) {
    buf[i] = z[t - lags + i] - last;
  }
  // The absolute (normalised) level lets the network learn mean reversion,
  // which keeps long recursive forecasts from drifting away.
  buf[lags] = last;
  return buf;
}

function trainEnsemble(
  z: number[],
  end: number,
  lags: number,
  hidden: number,
  epochs: number,
  members: number,
  seed: number
): TinyMlp[] {
  const nets: TinyMlp[] = [];
  const buf = new Float64Array(lags + 1);
  const targets: number[] = [];
  for (let t = lags; t < end; t++) {
    targets.push(t);
  }
  for (let k = 0; k < members; k++) {
    const rand = mulberry32(seed + k * 7919);
    const net = new TinyMlp(lags + 1, hidden, rand);
    const order = [...targets];
    for (let e = 0; e < epochs; e++) {
      // Fisher–Yates shuffle
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const lr = 0.01 * (1 - e / (epochs + 1));
      for (const t of order) {
        window(z, t, lags, buf);
        net.trainSample(buf, z[t] - z[t - 1], lr, 1e-4);
      }
    }
    nets.push(net);
  }
  return nets;
}

function ensemblePredict(nets: TinyMlp[], z: number[], t: number, lags: number, buf: Float64Array): number[] {
  window(z, t, lags, buf);
  return nets.map((n) => z[t - 1] + n.predict(buf));
}

/** Median time step between consecutive samples. */
export function medianStep(times: number[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (d > 0) {
      diffs.push(d);
    }
  }
  return diffs.length ? median(diffs) : 1000;
}

export function forecast(
  times: number[],
  rawValues: Array<number | null>,
  opts: ForecastOptions
): ForecastResult | ForecastFailure {
  const started = Date.now();
  const filled = fillGaps(rawValues);
  if (!filled) {
    return { ok: false, reason: 'No numeric values' };
  }
  const members = opts.members ?? 5;
  const hidden = opts.hidden ?? 12;
  const lags = Math.max(3, Math.min(opts.lags ?? 16, Math.floor(filled.length / 5)));
  if (filled.length < lags * 3 + 10) {
    return { ok: false, reason: `Need at least ${lags * 3 + 10} points (have ${filled.length})` };
  }
  // Fewer epochs on long series keeps training around a few hundred ms.
  const epochs = opts.epochs ?? Math.max(8, Math.min(40, Math.round(6000 / filled.length)));
  const seed = opts.seed ?? 42;

  // z-score normalisation
  const mu = filled.reduce((a, b) => a + b, 0) / filled.length;
  const sd = Math.sqrt(filled.reduce((a, b) => a + (b - mu) ** 2, 0) / filled.length) || 1;
  const z = filled.map((v) => (v - mu) / sd);
  const buf = new Float64Array(lags + 1);

  // 1) Honest back-test on the last 20 %.
  const split = Math.max(lags + 5, Math.floor(z.length * 0.8));
  const testNets = trainEnsemble(z, split, lags, hidden, epochs, members, seed);
  let modelErr = 0;
  let naiveErr = 0;
  for (let t = split; t < z.length; t++) {
    const preds = ensemblePredict(testNets, z, t, lags, buf);
    const mean = preds.reduce((a, b) => a + b, 0) / preds.length;
    modelErr += Math.abs(mean - z[t]);
    naiveErr += Math.abs(z[t - 1] - z[t]);
  }
  const nTest = Math.max(1, z.length - split);
  const modelMae = (modelErr / nTest) * sd;
  const naiveMae = (naiveErr / nTest) * sd;

  // 2) Final fit on everything.
  const nets = trainEnsemble(z, z.length, lags, hidden, epochs, members, seed + 1);

  // 3) In-sample residuals → anomalies (robust z-score).
  const residuals: number[] = [];
  for (let t = lags; t < z.length; t++) {
    const preds = ensemblePredict(nets, z, t, lags, buf);
    residuals.push(z[t] - preds.reduce((a, b) => a + b, 0) / preds.length);
  }
  const med = median(residuals);
  const residSd = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / residuals.length);
  // MAD is robust to the anomalies themselves, but collapses to ~0 when many residuals
  // are identical (e.g. a sensor that repeats values). A floor tied to the residual
  // standard deviation prevents flagging ordinary noise in that case.
  const mad = Math.max(median(residuals.map((r) => Math.abs(r - med))) * 1.4826, 0.3 * residSd, 1e-9);
  const anomalies: number[] = [];
  residuals.forEach((r, i) => {
    const idx = i + lags;
    if (rawValues[idx] !== null && Math.abs((r - med) / mad) > opts.sensitivity) {
      anomalies.push(idx);
    }
  });

  // 4) Recursive multi-step forecast per ensemble member.
  const horizon = Math.max(1, Math.round(opts.horizon));
  const paths = nets.map((net) => {
    const path = [...z];
    for (let h = 0; h < horizon; h++) {
      const t = path.length;
      window(path, t, lags, buf);
      path.push(path[t - 1] + net.predict(buf));
    }
    return path.slice(z.length);
  });
  const step = medianStep(times);
  const lastTime = times[times.length - 1];
  const out: ForecastResult = {
    ok: true,
    times: [],
    mean: [],
    lower: [],
    upper: [],
    anomalies,
    modelMae,
    naiveMae,
    improvement: naiveMae > 0 ? (naiveMae - modelMae) / naiveMae : 0,
    lags,
    members,
    trainMs: 0,
  };
  for (let h = 0; h < horizon; h++) {
    const vals = paths.map((p) => p[h]);
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const epistemic = vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length;
    const aleatoric = residSd * residSd * (h + 1);
    const s = Math.sqrt(epistemic + aleatoric);
    out.times.push(lastTime + step * (h + 1));
    out.mean.push(m * sd + mu);
    out.lower.push((m - 1.96 * s) * sd + mu);
    out.upper.push((m + 1.96 * s) * sd + mu);
  }
  out.trainMs = Date.now() - started;
  return out;
}
