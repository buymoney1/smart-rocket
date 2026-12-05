import type { MotionSample } from "@/lib/sensor/types";

/**
 * Incremental (streaming) stroke detector.
 *
 * The batch detector in `lib/sensor/detection.ts` needs the whole session to
 * compute its adaptive threshold and will prematurely close an open stroke when
 * re-run on a sliding window. For the live monitor we therefore use this O(1)
 * per-sample state machine that mirrors the same logic:
 *
 *   smoothed gyro magnitude (EMA) -> adaptive threshold (median + k*robustStd of a
 *   rolling idle baseline, floored) -> hysteresis on close -> refractory period ->
 *   min/max duration gates -> dynamic-acceleration confirmation.
 *
 * When a stroke closes it emits the captured `MotionSample[]` window plus the peak
 * location, ready for `extractFeatures` / orientation analysis. All thresholds are
 * documented and conservative; a single 6-axis IMU cannot distinguish ball contact
 * or true stroke types, so this only marks "a swing-like motion occurred".
 */
export interface LiveDetectorOptions {
  /** absolute floor for the trigger (deg/s) */
  absMinGyroDps: number;
  /** threshold = median + k * robustStd (MAD) */
  kRobustStd: number;
  /** close threshold as a fraction of the trigger threshold */
  hysteresis: number;
  /** minimum time between two stroke starts (ms) */
  refractoryMs: number;
  /** minimum valid stroke duration (ms) */
  minDurationMs: number;
  /** maximum stroke duration (ms) */
  maxDurationMs: number;
  /** EMA weight on the newest sample (higher = snappier) */
  emaAlpha: number;
  /** number of idle smoothed values kept for the baseline */
  baselineWindow: number;
  /** recompute the baseline threshold every N idle samples */
  baselineRecomputeEvery: number;
  /** dynamic-acceleration confirmation floor (g); 0 disables it */
  accelConfirmG: number;
  /** how many samples of pre-trigger history to prepend */
  preTrigger: number;
}

export const DEFAULT_LIVE_DETECTOR_OPTIONS: LiveDetectorOptions = {
  absMinGyroDps: 40,
  kRobustStd: 4,
  hysteresis: 0.5,
  refractoryMs: 150,
  minDurationMs: 60,
  maxDurationMs: 1500,
  emaAlpha: 0.4,
  baselineWindow: 120,
  baselineRecomputeEvery: 20,
  accelConfirmG: 0.15,
  preTrigger: 12,
};

export interface DetectedLiveStroke {
  /** the captured stroke window (with a little pre-trigger context) */
  samples: MotionSample[];
  /** index of the impact/peak sample within `samples` */
  peakIndex: number;
  /** peak smoothed angular magnitude observed, deg/s */
  peakGyroDps: number;
  startTimeMs: number;
  endTimeMs: number;
  peakTimeMs: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function robustStd(values: number[], med: number): number {
  if (values.length === 0) return 0;
  const dev = values.map((v) => Math.abs(v - med));
  return median(dev) * 1.4826;
}

export class LiveStrokeDetector {
  private o: LiveDetectorOptions;

  private ema = 0;
  private hasEma = false;

  private baseline: number[] = [];
  private idleSinceRecompute = 0;
  private threshold: number;
  private endThreshold: number;

  private inStroke = false;
  private preTrigger: MotionSample[] = [];
  private seg: MotionSample[] = [];
  private segPeakActual = 0;
  private segPeakIndex = 0;
  private segPeakT = 0;
  private segDynAccelOk = false;
  private segStartT = 0;
  private lastStartT = Number.NEGATIVE_INFINITY;

  constructor(options: Partial<LiveDetectorOptions> = {}) {
    this.o = { ...DEFAULT_LIVE_DETECTOR_OPTIONS, ...options };
    this.threshold = this.o.absMinGyroDps;
    this.endThreshold = this.threshold * this.o.hysteresis;
  }

  /** Reset the state machine (e.g. on connect/disconnect). */
  reset(): void {
    this.ema = 0;
    this.hasEma = false;
    this.baseline = [];
    this.idleSinceRecompute = 0;
    this.threshold = this.o.absMinGyroDps;
    this.endThreshold = this.threshold * this.o.hysteresis;
    this.inStroke = false;
    this.preTrigger = [];
    this.seg = [];
    this.segPeakActual = 0;
    this.segPeakIndex = 0;
    this.segPeakT = 0;
    this.segDynAccelOk = false;
    this.segStartT = 0;
    this.lastStartT = Number.NEGATIVE_INFINITY;
  }

  /** Current trigger threshold (deg/s), for display/debugging. */
  get currentThresholdDps(): number {
    return this.threshold;
  }

  /**
   * Feed one IMU sample. Returns the completed stroke (if this sample closed one),
   * otherwise null. O(1) amortised per call.
   */
  push(sample: MotionSample): DetectedLiveStroke | null {
    const gyroMag = Math.hypot(sample.gx, sample.gy, sample.gz);
    const dynAccel = Math.max(0, Math.hypot(sample.ax, sample.ay, sample.az) - 1);

    if (!this.hasEma) {
      this.ema = gyroMag;
      this.hasEma = true;
    } else {
      this.ema = this.o.emaAlpha * gyroMag + (1 - this.o.emaAlpha) * this.ema;
    }
    const v = this.ema;

    if (!this.inStroke) {
      // Maintain the idle baseline (only fed while idle, so strokes never poison it).
      this.baseline.push(v);
      if (this.baseline.length > this.o.baselineWindow) this.baseline.shift();
      if (++this.idleSinceRecompute >= this.o.baselineRecomputeEvery) {
        this.recomputeThreshold();
        this.idleSinceRecompute = 0;
      }

      // Pre-trigger ring so the window includes the very start of the motion.
      this.preTrigger.push(sample);
      if (this.preTrigger.length > this.o.preTrigger) this.preTrigger.shift();

      if (v >= this.threshold && sample.t - this.lastStartT >= this.o.refractoryMs) {
        this.startStroke(sample, gyroMag);
      }
      return null;
    }

    // --- In stroke ---
    this.seg.push(sample);
    if (gyroMag > this.segPeakActual) {
      this.segPeakActual = gyroMag;
      this.segPeakIndex = this.seg.length - 1;
      this.segPeakT = sample.t;
    }
    if (dynAccel >= this.o.accelConfirmG) this.segDynAccelOk = true;

    const dur = sample.t - this.segStartT;
    if (v <= this.endThreshold || dur >= this.o.maxDurationMs) {
      return this.closeStroke(sample.t, dur);
    }
    return null;
  }

  private startStroke(sample: MotionSample, gyroMag: number): void {
    this.inStroke = true;
    // Copy pre-trigger context (already includes the current sample).
    this.seg = this.preTrigger.slice();
    this.segStartT = sample.t;
    this.segPeakActual = gyroMag;
    this.segPeakIndex = this.seg.length - 1;
    this.segPeakT = sample.t;
    this.segDynAccelOk = false;
    // Clear the baseline so stroke values don't contaminate the next threshold.
    this.baseline = [];
    this.idleSinceRecompute = 0;
  }

  private closeStroke(endTimeMs: number, dur: number): DetectedLiveStroke | null {
    const samples = this.seg;
    const startT = this.segStartT;
    const peakIndex = this.segPeakIndex;
    const peakGyro = this.segPeakActual;
    const peakT = this.segPeakT;
    const accelOk = this.segDynAccelOk;

    // Reset in-stroke state.
    this.inStroke = false;
    this.preTrigger = [];
    this.seg = [];
    this.segPeakActual = 0;
    this.segPeakIndex = 0;
    this.segPeakT = 0;
    this.segDynAccelOk = false;

    const valid =
      (this.o.accelConfirmG <= 0 || accelOk) &&
      dur >= this.o.minDurationMs &&
      dur <= this.o.maxDurationMs;

    if (!valid) return null;

    this.lastStartT = startT;
    return {
      samples,
      peakIndex,
      peakGyroDps: round(peakGyro, 1),
      startTimeMs: startT,
      endTimeMs,
      peakTimeMs: peakT,
    };
  }

  private recomputeThreshold(): void {
    const med = median(this.baseline);
    const rstd = robustStd(this.baseline, med);
    this.threshold = Math.max(this.o.absMinGyroDps, med + this.o.kRobustStd * rstd);
    this.endThreshold = this.threshold * this.o.hysteresis;
  }
}

function round(v: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
