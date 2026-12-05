import type { StrokeFeatures } from "@/lib/sensor/types";
import type { OrientationQuality } from "@/lib/sensor/orientation3d";

/**
 * Stroke-type taxonomy for the live motion-intelligence layer.
 *
 * IMPORTANT (scientific honesty): the TTSWING-main reference dataset has NO
 * stroke-type labels — only three swing modes and per-swing magnitude aggregates.
 * Every stroke-type label produced here is therefore a HEURISTIC estimate derived
 * from the 6-axis IMU (accel + gyro). It is intentionally conservative (bounded
 * confidence, explicit reasons) and is the single seam where a future trained ML
 * classifier can be dropped in without touching the UI.
 */
export type StrokeType =
  | "forehand_drive"
  | "backhand_drive"
  | "forehand_loop"
  | "backhand_loop"
  | "forehand_topspin"
  | "backhand_topspin"
  | "push"
  | "backspin_chop"
  | "block"
  | "smash"
  | "serve"
  | "flick"
  | "lob"
  | "side_spin"
  | "unknown";

export const STROKE_LABELS_FA: Record<StrokeType, string> = {
  forehand_drive: "فورهند درایو",
  backhand_drive: "بک‌هند درایو",
  forehand_loop: "فورهند لوپ",
  backhand_loop: "بک‌هند لوپ",
  forehand_topspin: "فورهند تاپ‌اسپین",
  backhand_topspin: "بک‌هند تاپ‌اسپین",
  push: "پوش",
  backspin_chop: "بک‌اسپین / چاپ",
  block: "بلاک",
  smash: "اسمش",
  serve: "سرویس",
  flick: "فلیک",
  lob: "لوب",
  side_spin: "ساید‌اسپین",
  unknown: "نامشخص",
};

/** Which side of the body the stroke was played on. */
export type Handedness = "RIGHT" | "LEFT" | "UNKNOWN";

/** Orientation/kinematic summary derived for one detected stroke. */
export interface StrokeKinematics {
  /** racket roll (blade plane tilt) at the impact/peak frame, degrees */
  impactRollDeg: number;
  /** racket pitch at the impact/peak frame, degrees */
  impactPitchDeg: number;
  /** pitch at the first frame of the stroke */
  startPitchDeg: number;
  /** pitch at the last frame of the stroke */
  endPitchDeg: number;
  /** net pitch change across the stroke (end - start), degrees */
  pitchChangeDeg: number;
  /**
   * Signed rotation about the world vertical axis accumulated over the stroke,
   * degrees. Its SIGN is the forehand/backhand proxy (handedness-dependent); a
   * 6-axis IMU cannot measure absolute heading, so this is RELATIVE only.
   */
  integratedYawDeg: number;
  /**
   * 0..1 ratio of vertical-motion rotation (about horizontal axes) to total
   * rotation. High = loop/topspin-like (racket travels up), low = horizontal
   * drive/block-like. NOT a spin measurement.
   */
  verticalMotion: number;
  /** peak |world-vertical angular rate| during the stroke, deg/s */
  yawRatePeakDps: number;
  /** spread of the blade orientation during the stroke (steadiness proxy), degrees */
  angleStdDeg: number;
  /** mean orientation-estimate confidence over the stroke, 0..1 */
  meanConfidence: number;
  /** session-quality label for the orientation estimate */
  quality: OrientationQuality;
}

export interface ClassificationResult {
  type: StrokeType;
  labelFa: string;
  /** 0..1 heuristic confidence (never treated as ML-validated) */
  confidence: number;
  handedness: Handedness;
  /** short, data-grounded reasons behind the label */
  reasons: string[];
}

export interface TechniqueScore {
  /** 0..100, or null when there is not enough valid data */
  total: number | null;
  components: {
    smoothness: number | null;
    orientationSteadiness: number | null;
    estimateConfidence: number | null;
    jerkControl: number | null;
  };
  notes: string[];
}

export interface ReferenceHint {
  metric: "peakGyroDps" | "peakAccelG";
  playerValue: number;
  referenceMean: number;
  referenceStd: number;
  zScore: number;
  status: "ESTIMATED" | "INSUFFICIENT_DATA";
  note: string;
}

export interface LiveStrokeAnalysis {
  /** monotonically increasing per-detector id */
  id: number;
  /** wall-clock (performance.now) when the analysis was produced */
  atMs: number;
  /** device timestamp of the impact/peak frame */
  peakTimeMs: number;
  features: StrokeFeatures;
  kinematics: StrokeKinematics;
  classification: ClassificationResult;
  technique: TechniqueScore;
  /** rough comparison of raw magnitudes vs the overall reference distribution */
  reference: ReferenceHint[];
  /** short Persian coaching report */
  coaching: string;
}
