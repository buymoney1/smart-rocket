// Canonical sensor data types shared across the processing pipeline.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A single IMU sample in physical units: acceleration in g, angular rate in deg/s. */
export interface MotionSample {
  t: number; // timestamp in milliseconds (monotonic relative to session start)
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
}

/** A raw packet exactly as received over BLE (before unit conversion). */
export interface RawImuPacket {
  timestampMs: number;
  axRaw: number;
  ayRaw: number;
  azRaw: number;
  gxRaw: number;
  gyRaw: number;
  gzRaw: number;
}

export interface CalibrationBias {
  accel: Vec3; // in g
  gyro: Vec3; // in deg/s
  noiseLevel: number; // std of gyro magnitude during static window
}

export interface StrokeSegment {
  startIndex: number;
  endIndex: number;
  peakIndex: number;
  startTimeMs: number;
  endTimeMs: number;
  peakTimeMs: number;
}

export interface StrokeFeatures {
  durationMs: number;
  peakAccelG: number;
  meanAccelG: number;
  rmsAccelG: number;
  peakGyroDps: number;
  meanGyroDps: number;
  rmsGyroDps: number;
  jerk: number;
  smoothness: number; // 1 / (1 + jerk), bounded 0..1
  peakAccelTimeMs: number;
}

export interface SwingModeClassification {
  label: "swing_in_air" | "full_power_stroke" | "stable_hitting" | "unknown";
  confidence: number; // 0..1
}

export interface SensorHealth {
  sampleCount: number;
  durationMs: number;
  estimatedRateHz: number;
  expectedRateHz: number;
  gapCount: number;
  largestGapMs: number;
  estimatedPacketLoss: number; // 0..1
  saturationCount: number;
  saturated: boolean;
}
