import type { MotionSample } from "./types";

/** Euclidean magnitude of a 3-vector. */
export function magnitude(x: number, y: number, z: number): number {
  return Math.hypot(x, y, z);
}

export function accelMagnitudeSeries(samples: MotionSample[]): number[] {
  return samples.map((s) => magnitude(s.ax, s.ay, s.az));
}

export function gyroMagnitudeSeries(samples: MotionSample[]): number[] {
  return samples.map((s) => magnitude(s.gx, s.gy, s.gz));
}

/**
 * Dynamic acceleration magnitude: |a| with the 1g gravity component removed.
 * Useful for isolating motion from the static orientation-dependent gravity.
 */
export function dynamicAccelSeries(samples: MotionSample[]): number[] {
  return samples.map((s) => Math.max(0, magnitude(s.ax, s.ay, s.az) - 1));
}

/** Centered moving-average smoothing over a window of `window` samples. */
export function movingAverage(values: number[], window: number): number[] {
  const w = Math.max(1, Math.floor(window));
  if (w === 1) return values.slice();
  const half = Math.floor(w / 2);
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let count = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j >= 0 && j < values.length) {
        sum += values[j];
        count++;
      }
    }
    out[i] = sum / count;
  }
  return out;
}

/** First-order exponential low-pass filter. alpha in (0,1], lower = smoother. */
export function lowPass(values: number[], alpha = 0.2): number[] {
  if (values.length === 0) return [];
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = alpha * values[i] + (1 - alpha) * out[i - 1];
  }
  return out;
}

/** First-order exponential high-pass filter (signal minus its low-pass). */
export function highPass(values: number[], alpha = 0.2): number[] {
  const lp = lowPass(values, alpha);
  return values.map((v, i) => v - lp[i]);
}
