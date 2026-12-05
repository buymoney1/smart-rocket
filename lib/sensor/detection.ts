import { dynamicAccelSeries, gyroMagnitudeSeries, movingAverage } from "./filtering";
import type { MotionSample, StrokeSegment } from "./types";

export interface DetectionOptions {
  /** Absolute floor for the angular-velocity trigger (deg/s). */
  absMinGyroDps?: number;
  /** Threshold = median + k * robustStd (MAD based). */
  kRobustStd?: number;
  /** End-of-stroke threshold as a fraction of the trigger threshold. */
  hysteresis?: number;
  /** Minimum time between two stroke starts (ms). */
  refractoryMs?: number;
  /** Minimum valid stroke duration (ms). Shorter bursts are treated as noise. */
  minDurationMs?: number;
  /** Maximum stroke duration (ms). Longer segments are split/discarded. */
  maxDurationMs?: number;
  /** Smoothing window (samples) applied to the gyro-magnitude series. */
  smoothWindow?: number;
  /** Dynamic-acceleration confirmation floor (g); 0 disables confirmation. */
  accelConfirmG?: number;
}

const DEFAULTS: Required<DetectionOptions> = {
  absMinGyroDps: 40,
  kRobustStd: 4,
  hysteresis: 0.5,
  refractoryMs: 150,
  minDurationMs: 60,
  maxDurationMs: 1500,
  smoothWindow: 3,
  accelConfirmG: 0.15,
};

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function robustStd(values: number[], med: number): number {
  const dev = values.map((v) => Math.abs(v - med));
  const mad = median(dev);
  return mad * 1.4826;
}

/**
 * Detect swing strokes from an IMU stream using an adaptive threshold on the
 * smoothed gyroscope magnitude, with hysteresis, a refractory period, and a
 * dynamic-acceleration confirmation to reject slow pickups/handling noise.
 */
export function detectStrokes(
  samples: MotionSample[],
  options: DetectionOptions = {}
): StrokeSegment[] {
  const opts: Required<DetectionOptions> = { ...DEFAULTS, ...options };
  if (samples.length < 5) return [];

  const gyroMagRaw = gyroMagnitudeSeries(samples);
  const gyroMag = movingAverage(gyroMagRaw, opts.smoothWindow);
  const dynAccel = dynamicAccelSeries(samples);

  const med = median(gyroMag);
  const rstd = robustStd(gyroMag, med);
  const threshold = Math.max(opts.absMinGyroDps, med + opts.kRobustStd * rstd);
  const endThreshold = threshold * opts.hysteresis;

  const segments: StrokeSegment[] = [];
  let inStroke = false;
  let startIndex = 0;
  let peakIndex = 0;
  let peakValue = 0;
  let lastStartTime = -Infinity;

  const closeStroke = (endIndex: number) => {
    const startTimeMs = samples[startIndex].t;
    const endTimeMs = samples[endIndex].t;
    const duration = endTimeMs - startTimeMs;

    // Confirm with acceleration energy somewhere in the window.
    let accelOk = opts.accelConfirmG <= 0;
    if (!accelOk) {
      for (let k = startIndex; k <= endIndex; k++) {
        if (dynAccel[k] >= opts.accelConfirmG) {
          accelOk = true;
          break;
        }
      }
    }

    if (
      accelOk &&
      duration >= opts.minDurationMs &&
      duration <= opts.maxDurationMs &&
      startTimeMs >= lastStartTime + opts.refractoryMs
    ) {
      segments.push({
        startIndex,
        endIndex,
        peakIndex,
        startTimeMs,
        endTimeMs,
        peakTimeMs: samples[peakIndex].t,
      });
      lastStartTime = startTimeMs;
    }
  };

  for (let i = 0; i < samples.length; i++) {
    const v = gyroMag[i];
    if (!inStroke) {
      if (v >= threshold) {
        inStroke = true;
        startIndex = i;
        peakIndex = i;
        peakValue = v;
      }
    } else {
      if (v > peakValue) {
        peakValue = v;
        peakIndex = i;
      }
      if (v <= endThreshold) {
        inStroke = false;
        closeStroke(i);
      }
    }
  }

  // Close a stroke that never dropped below the end threshold.
  if (inStroke) closeStroke(samples.length - 1);

  return segments;
}
