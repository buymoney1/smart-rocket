import { clamp } from "@/lib/utils";
import { accelMagnitudeSeries, gyroMagnitudeSeries } from "./filtering";
import type { MotionSample, StrokeFeatures, StrokeSegment } from "./types";

/**
 * Extract per-stroke kinematic features over the detected segment window.
 * All acceleration values are in g and angular rates in deg/s.
 *
 * Jerk is the mean magnitude of the acceleration derivative (g/s); smoothness
 * maps jerk to a bounded 0..1 "lower is smoother" indicator.
 */
export function extractFeatures(samples: MotionSample[], seg: StrokeSegment): StrokeFeatures {
  const slice = samples.slice(seg.startIndex, seg.endIndex + 1);
  if (slice.length === 0) {
    return {
      durationMs: 0,
      peakAccelG: 0,
      meanAccelG: 0,
      rmsAccelG: 0,
      peakGyroDps: 0,
      meanGyroDps: 0,
      rmsGyroDps: 0,
      jerk: 0,
      smoothness: 1,
      peakAccelTimeMs: 0,
    };
  }

  const accelMag = accelMagnitudeSeries(slice);
  const gyroMag = gyroMagnitudeSeries(slice);
  const n = slice.length;

  let peakAccelG = 0;
  let peakAccelTimeMs = slice[0].t;
  let sumAccel = 0;
  let sumAccelSq = 0;
  for (let i = 0; i < n; i++) {
    const a = accelMag[i];
    if (a > peakAccelG) {
      peakAccelG = a;
      peakAccelTimeMs = slice[i].t;
    }
    sumAccel += a;
    sumAccelSq += a * a;
  }

  let peakGyroDps = 0;
  let sumGyro = 0;
  let sumGyroSq = 0;
  for (let i = 0; i < n; i++) {
    const g = gyroMag[i];
    if (g > peakGyroDps) peakGyroDps = g;
    sumGyro += g;
    sumGyroSq += g * g;
  }

  // Jerk: derivative of the acceleration vector magnitude.
  let jerkSum = 0;
  let jerkCount = 0;
  for (let i = 1; i < n; i++) {
    const dt = (slice[i].t - slice[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const da = accelMag[i] - accelMag[i - 1];
    jerkSum += Math.abs(da) / dt;
    jerkCount++;
  }
  const jerk = jerkCount > 0 ? jerkSum / jerkCount : 0;

  const durationMs = slice[n - 1].t - slice[0].t;

  return {
    durationMs,
    peakAccelG: round(peakAccelG),
    meanAccelG: round(sumAccel / n),
    rmsAccelG: round(Math.sqrt(sumAccelSq / n)),
    peakGyroDps: round(peakGyroDps),
    meanGyroDps: round(sumGyro / n),
    rmsGyroDps: round(Math.sqrt(sumGyroSq / n)),
    jerk: round(jerk),
    smoothness: round(clamp(1 / (1 + jerk / 1000), 0, 1)),
    peakAccelTimeMs: peakAccelTimeMs,
  };
}

function round(v: number, dp = 3): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
