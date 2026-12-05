import { gyroMagnitudeSeries, accelMagnitudeSeries } from "./filtering";
import type { MotionSample, SensorHealth } from "./types";

const ACCEL_SATURATION_G = 15.5; // near ±16g range limit
const GYRO_SATURATION_DPS = 1980; // near ±2000 dps range limit

/**
 * Summarise stream health: effective sampling rate, gaps / estimated packet
 * loss, and sensor saturation. Used for the live-monitor "sensor health" panel
 * and stored as a data-quality note on each session.
 */
export function analyzeHealth(samples: MotionSample[], expectedRateHz: number): SensorHealth {
  const n = samples.length;
  if (n === 0) {
    return {
      sampleCount: 0,
      durationMs: 0,
      estimatedRateHz: 0,
      expectedRateHz,
      gapCount: 0,
      largestGapMs: 0,
      estimatedPacketLoss: 0,
      saturationCount: 0,
      saturated: false,
    };
  }

  const durationMs = samples[n - 1].t - samples[0].t;
  const expectedInterval = expectedRateHz > 0 ? 1000 / expectedRateHz : 0;
  const estimatedRateHz =
    durationMs > 0 ? round(((n - 1) / durationMs) * 1000, 1) : expectedRateHz;

  let gapCount = 0;
  let largestGapMs = 0;
  let lostMs = 0;
  for (let i = 1; i < n; i++) {
    const dt = samples[i].t - samples[i - 1].t;
    if (dt > largestGapMs) largestGapMs = dt;
    if (expectedInterval > 0 && dt > 2.5 * expectedInterval) {
      gapCount++;
      lostMs += dt - expectedInterval;
    }
  }

  const estimatedPacketLoss =
    durationMs > 0 ? round(Math.min(1, lostMs / durationMs), 4) : 0;

  const accelMag = accelMagnitudeSeries(samples);
  const gyroMag = gyroMagnitudeSeries(samples);
  let saturationCount = 0;
  for (let i = 0; i < n; i++) {
    if (accelMag[i] >= ACCEL_SATURATION_G || gyroMag[i] >= GYRO_SATURATION_DPS) {
      saturationCount++;
    }
  }

  return {
    sampleCount: n,
    durationMs: round(durationMs),
    estimatedRateHz,
    expectedRateHz,
    gapCount,
    largestGapMs: round(largestGapMs, 1),
    estimatedPacketLoss,
    saturationCount,
    saturated: saturationCount > 0,
  };
}

function round(v: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
