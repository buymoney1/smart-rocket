import { coefficientOfVariation, mean } from "./statistics";
import { clamp } from "@/lib/utils";
import type { StrokeFeatures } from "@/lib/sensor/types";

/**
 * TTSwing Performance Score — 0..100.
 *
 * Every component has a documented, testable formula. When the data needed for a
 * component is absent the value is `null` (rendered as "Insufficient Data"),
 * never a fabricated number.
 *
 *   movementConsistency  = 100 * exp(-CV(peakGyroDps))          lower spread of swing speed => higher
 *   accelerationControl  = 100 * exp(-CV(peakAccelG))           lower spread of peak accel  => higher
 *   motionStability      = 100 * mean(smoothness)               smoothness in [0,1] per stroke
 *   repeatability        = 100 * exp(-mean(CVgyro, CVaccel))     combined repeatability
 *   swingControl         = 100 * exp(-meanJerk / 500)           less jerky => higher
 *   overall              = mean(available components)
 *
 * Forehand / backhand / serve scores require stroke-TYPE labels, which the
 * reference dataset does not provide. They are intentionally `null` until a
 * labelled stroke-type model exists.
 */
export interface ScoreBreakdown {
  overall: number | null;
  forehand: number | null;
  backhand: number | null;
  serve: number | null;
  swingControl: number | null;
  movementConsistency: number | null;
  accelerationControl: number | null;
  motionStability: number | null;
  repeatability: number | null;
  details: {
    strokeCount: number;
    cvPeakGyro: number | null;
    cvPeakAccel: number | null;
    meanJerk: number | null;
    meanSmoothness: number | null;
    componentsUsed: string[];
    notes: string[];
  };
}

export function computeScores(strokes: StrokeFeatures[]): ScoreBreakdown {
  const n = strokes.length;
  const notes: string[] = [];

  if (n === 0) {
    return {
      overall: null,
      forehand: null,
      backhand: null,
      serve: null,
      swingControl: null,
      movementConsistency: null,
      accelerationControl: null,
      motionStability: null,
      repeatability: null,
      details: {
        strokeCount: 0,
        cvPeakGyro: null,
        cvPeakAccel: null,
        meanJerk: null,
        meanSmoothness: null,
        componentsUsed: [],
        notes: ["هیچ ضربه‌ای شناسایی نشد؛ امتیاز قابل محاسبه نیست."],
      },
    };
  }

  const peaksGyro = strokes.map((s) => s.peakGyroDps);
  const peaksAccel = strokes.map((s) => s.peakAccelG);
  const smoothness = strokes.map((s) => s.smoothness);
  const jerks = strokes.map((s) => s.jerk);

  const cvGyro = coefficientOfVariation(peaksGyro);
  const cvAccel = coefficientOfVariation(peaksAccel);
  const meanJerk = mean(jerks);
  const meanSmoothness = mean(smoothness);

  const componentsUsed: string[] = [];
  const movementConsistency = clamp(100 * Math.exp(-cvGyro), 0, 100);
  if (n >= 2) componentsUsed.push("movementConsistency");

  const accelerationControl = clamp(100 * Math.exp(-cvAccel), 0, 100);
  if (n >= 2) componentsUsed.push("accelerationControl");

  const motionStability = clamp(meanSmoothness * 100, 0, 100);
  componentsUsed.push("motionStability");

  const repeatability = clamp(100 * Math.exp(-(cvGyro + cvAccel) / 2), 0, 100);
  if (n >= 2) componentsUsed.push("repeatability");

  const swingControl = clamp(100 * Math.exp(-meanJerk / 500), 0, 100);
  componentsUsed.push("swingControl");

  const componentValues = [
    n >= 2 ? movementConsistency : null,
    n >= 2 ? accelerationControl : null,
    motionStability,
    n >= 2 ? repeatability : null,
    swingControl,
  ].filter((v): v is number => v !== null);

  const overall =
    componentValues.length > 0
      ? clamp(mean(componentValues), 0, 100)
      : null;

  if (n < 2) {
    notes.push("برای شاخص‌های ثبات/تکرارپذیری حداقل ۲ ضربه لازم است.");
  }
  notes.push(
    "امتیاز فورهند/بک‌هند/سرویس تنها با مدل برچسب‌خورده نوع ضربه قابل محاسبه است (در حال حاضر در دسترس نیست)."
  );

  return {
    overall: round(overall),
    forehand: null,
    backhand: null,
    serve: null,
    swingControl: round(swingControl),
    movementConsistency: n >= 2 ? round(movementConsistency) : null,
    accelerationControl: n >= 2 ? round(accelerationControl) : null,
    motionStability: round(motionStability),
    repeatability: n >= 2 ? round(repeatability) : null,
    details: {
      strokeCount: n,
      cvPeakGyro: round(cvGyro, 4),
      cvPeakAccel: round(cvAccel, 4),
      meanJerk: round(meanJerk),
      meanSmoothness: round(meanSmoothness, 4),
      componentsUsed,
      notes,
    },
  };
}

function round(v: number | null, dp = 2): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
