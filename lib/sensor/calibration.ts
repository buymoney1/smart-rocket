import { gyroMagnitudeSeries } from "./filtering";
import type { CalibrationBias, MotionSample } from "./types";

/**
 * Estimate sensor bias from a static window (device at rest).
 * - Gyroscope bias: mean angular rate per axis (should be ~0 at rest).
 * - Accelerometer bias: left at zero; gravity is intentionally preserved so the
 *   orientation filter can use it. Static acceleration noise is reported.
 */
export function estimateCalibration(staticSamples: MotionSample[]): CalibrationBias {
  const n = staticSamples.length || 1;
  let gx = 0;
  let gy = 0;
  let gz = 0;
  for (const s of staticSamples) {
    gx += s.gx;
    gy += s.gy;
    gz += s.gz;
  }
  const gyroBias = { x: gx / n, y: gy / n, z: gz / n };

  const mags = gyroMagnitudeSeries(staticSamples);
  const mean = mags.reduce((a, b) => a + b, 0) / (mags.length || 1);
  const variance = mags.reduce((a, b) => a + (b - mean) ** 2, 0) / (mags.length || 1);

  return {
    accel: { x: 0, y: 0, z: 0 },
    gyro: gyroBias,
    noiseLevel: Math.sqrt(variance),
  };
}

/** Apply calibration bias to a sample stream. Returns new samples. */
export function applyCalibration(samples: MotionSample[], bias: CalibrationBias): MotionSample[] {
  return samples.map((s) => ({
    t: s.t,
    ax: s.ax - bias.accel.x,
    ay: s.ay - bias.accel.y,
    az: s.az - bias.accel.z,
    gx: s.gx - bias.gyro.x,
    gy: s.gy - bias.gyro.y,
    gz: s.gz - bias.gyro.z,
  }));
}

export const ZERO_BIAS: CalibrationBias = {
  accel: { x: 0, y: 0, z: 0 },
  gyro: { x: 0, y: 0, z: 0 },
  noiseLevel: 0,
};
