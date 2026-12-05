import type { MotionSample } from "./types";

/**
 * 3D racket orientation estimation from a 6-axis IMU (accelerometer + gyroscope).
 *
 * SCIENTIFIC HONESTY
 * ------------------
 * A 6-axis IMU cannot observe absolute heading (yaw): there is no magnetometer in
 * the packet, so yaw is integrated from the gyroscope and WILL drift over time.
 * Roll/pitch are fused with the gravity vector and are reliable at low dynamics but
 * degrade during fast swings (linear acceleration corrupts the gravity estimate).
 *
 * This module therefore emits, per frame, a `confidence` in [0,1] plus per-frame
 * quality flags, and a session-level `quality` label. It never claims absolute,
 * magnetometer-grade orientation.
 *
 * Filter choice: Complementary filter (alpha high-pass on gyro, low-pass on accel).
 * Madgwick/Mahony were considered but assume a magnetic reference for a full 9-axis
 * solution or add tuning/initialisation risk without improving the yaw gap here
 * (see TTSWING_HARDWARE_LIMITATIONS.md). Complementary is transparent and stable.
 */

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

export interface OrientationFrame {
  /** session-relative timestamp in ms */
  tMs: number;
  rollDeg: number;
  pitchDeg: number;
  /** relative yaw (drifts; NOT absolute heading) */
  yawDeg: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** 0..1 estimate reliability for this frame */
  confidence: number;
  /** linear acceleration magnitude minus gravity, in g (proxy for dynamics) */
  linAccelG: number;
  /** true when the gyroscope is near/at its saturation limit */
  gyroSaturated: boolean;
}

export type OrientationQuality = "RELIABLE" | "DEGRADED" | "UNRELIABLE";

export interface OrientationSummary {
  frameCount: number;
  durationMs: number;
  meanRollDeg: number;
  meanPitchDeg: number;
  /** net yaw accumulated by the filter over the session (relative only) */
  yawRelativeDeg: number;
  /** peak angular speed observed, dps */
  peakGyroDps: number;
  meanConfidence: number;
  minConfidence: number;
  quality: OrientationQuality;
  /** fraction of frames whose gyroscope was saturated */
  saturationFraction: number;
  notes: string[];
}

export interface OrientationResult {
  frames: OrientationFrame[];
  summary: OrientationSummary;
}

const GYRO_SATURATION_DPS = 1980;

/** Multiply two quaternions (Hamilton product). */
export function quatMultiply(
  a: [number, number, number, number],
  b: [number, number, number, number]
): [number, number, number, number] {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Quaternion for rotation about an axis by an angle (radians). */
function quatFromAxisAngle(axis: "x" | "y" | "z", angleRad: number): [number, number, number, number] {
  const h = angleRad / 2;
  const s = Math.sin(h);
  const c = Math.cos(h);
  if (axis === "x") return [s, 0, 0, c];
  if (axis === "y") return [0, s, 0, c];
  return [0, 0, s, c];
}

/**
 * Convert Euler angles (degrees, ZYX intrinsic order: yaw about Z, pitch about Y,
 * roll about X) to a unit quaternion.
 */
export function eulerToQuaternion(
  rollDeg: number,
  pitchDeg: number,
  yawDeg: number
): [number, number, number, number] {
  const qx = quatFromAxisAngle("x", rollDeg * DEG2RAD);
  const qy = quatFromAxisAngle("y", pitchDeg * DEG2RAD);
  const qz = quatFromAxisAngle("z", yawDeg * DEG2RAD);
  // R = Rz * Ry * Rx
  return quatMultiply(quatMultiply(qz, qy), qx);
}

export interface OrientationFilterState {
  roll: number;
  pitch: number;
  yaw: number;
  prevT: number | null;
  initialized: boolean;
  peakGyro: number;
  saturated: number;
  count: number;
}

export function createFilterState(): OrientationFilterState {
  return { roll: 0, pitch: 0, yaw: 0, prevT: null, initialized: false, peakGyro: 0, saturated: 0, count: 0 };
}

/** Step the complementary filter by one sample, mutating and returning state. */
export function stepFilter(
  state: OrientationFilterState,
  s: MotionSample,
  alpha = 0.98
): OrientationFrame {
  const dt = state.prevT === null ? 0 : Math.max(0, (s.t - state.prevT) / 1000);

  const accelMag = Math.hypot(s.ax, s.ay, s.az);
  const gyroMag = Math.hypot(s.gx, s.gy, s.gz);
  state.peakGyro = Math.max(state.peakGyro, gyroMag);
  const isSat = gyroMag >= GYRO_SATURATION_DPS;
  if (isSat) state.saturated += 1;

  const rollAcc = Math.atan2(s.ay, s.az) * RAD2DEG;
  const pitchAcc = Math.atan2(-s.ax, Math.hypot(s.ay, s.az)) * RAD2DEG;

  if (!state.initialized) {
    state.roll = rollAcc;
    state.pitch = pitchAcc;
    state.yaw = 0;
    state.initialized = true;
  } else {
    state.roll = alpha * (state.roll + s.gx * dt) + (1 - alpha) * rollAcc;
    state.pitch = alpha * (state.pitch + s.gy * dt) + (1 - alpha) * pitchAcc;
    state.yaw = state.yaw + s.gz * dt;
  }
  state.prevT = s.t;
  state.count += 1;

  const accelTrust = clamp(1 - Math.abs(accelMag - 1) / 0.6, 0, 1);
  const dynamicTrust = clamp(1 - gyroMag / 1500, 0.15, 1);
  const gyroTrust = isSat ? 0.3 : 1;
  const confidence = clamp(0.55 * accelTrust + 0.25 * dynamicTrust + 0.2 * gyroTrust, 0, 1);
  const linAccelG = Math.abs(accelMag - 1);
  const [qx, qy, qz, qw] = eulerToQuaternion(state.roll, state.pitch, state.yaw);

  return {
    tMs: s.t,
    rollDeg: round(state.roll, 1),
    pitchDeg: round(state.pitch, 1),
    yawDeg: round(normalizeAngle(state.yaw), 1),
    qx: round(qx, 5),
    qy: round(qy, 5),
    qz: round(qz, 5),
    qw: round(qw, 5),
    confidence: round(confidence, 3),
    linAccelG: round(linAccelG, 3),
    gyroSaturated: isSat,
  };
}

/**
 * Estimate orientation for a full sample series.
 *
 * @param samples  chronological IMU samples (g, dps, ms)
 * @param alpha    complementary filter weight on the gyroscope (default 0.98)
 */
export function computeOrientation(samples: MotionSample[], alpha = 0.98): OrientationResult {
  const frames: OrientationFrame[] = [];
  const state = createFilterState();
  for (const s of samples) {
    frames.push(stepFilter(state, s, alpha));
  }
  return { frames, summary: summarizeFrames(frames, state.peakGyro, state.saturated) };
}

export function summarizeFrames(
  frames: OrientationFrame[],
  peakGyro: number,
  saturated: number
): OrientationSummary {
  const n = frames.length;
  if (n === 0) {
    return {
      frameCount: 0,
      durationMs: 0,
      meanRollDeg: 0,
      meanPitchDeg: 0,
      yawRelativeDeg: 0,
      peakGyroDps: 0,
      meanConfidence: 0,
      minConfidence: 0,
      quality: "UNRELIABLE",
      saturationFraction: 0,
      notes: ["داده‌ای برای تخمین وضعیت وجود ندارد."],
    };
  }

  let sumRoll = 0;
  let sumPitch = 0;
  let sumConf = 0;
  let minConf = 1;
  for (const f of frames) {
    sumRoll += f.rollDeg;
    sumPitch += f.pitchDeg;
    sumConf += f.confidence;
    minConf = Math.min(minConf, f.confidence);
  }
  const meanConf = sumConf / n;
  const durationMs = frames[n - 1].tMs - frames[0].tMs;

  const quality: OrientationQuality =
    meanConf >= 0.7 ? "RELIABLE" : meanConf >= 0.45 ? "DEGRADED" : "UNRELIABLE";

  const notes: string[] = [];
  notes.push("زاویه Yaw نسبی است و بدون مغناطیس‌سنج در طول زمان Drift می‌کند.");
  if (saturated > 0) {
    notes.push("ژیروسکوپ در بخشی از حرکت به حد اشباع رسیده و دقت زاویه کاهش یافته است.");
  }
  if (meanConf < 0.45) {
    notes.push("کیفیت داده برای تخمین وضعیت پایین است؛ نتیجه را با احتیاط تفسیر کنید.");
  }

  return {
    frameCount: n,
    durationMs: round(durationMs, 0),
    meanRollDeg: round(sumRoll / n, 1),
    meanPitchDeg: round(sumPitch / n, 1),
    yawRelativeDeg: round(frames[n - 1].yawDeg, 1),
    peakGyroDps: round(peakGyro, 0),
    meanConfidence: round(meanConf, 3),
    minConfidence: round(minConf, 3),
    quality,
    saturationFraction: round(saturated / n, 3),
    notes,
  };
}

/**
 * Down-sample an orientation series to roughly `targetHz`, preserving the first and
 * last frames. Used for compact batch storage (replay stays smooth enough while the
 * document stays small).
 */
export function downsampleFrames(
  frames: OrientationFrame[],
  sourceHz: number,
  targetHz = 20
): OrientationFrame[] {
  if (frames.length === 0) return [];
  const step = Math.max(1, Math.round(sourceHz / targetHz));
  const out: OrientationFrame[] = [];
  for (let i = 0; i < frames.length; i++) {
    if (i % step === 0 || i === frames.length - 1) out.push(frames[i]);
  }
  return out;
}

function round(v: number, dp = 2): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Normalise an angle to (-180, 180]. */
function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}
