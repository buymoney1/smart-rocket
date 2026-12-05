import type { StrokeFeatures } from "@/lib/sensor/types";
import type { StrokeKinematics, TechniqueScore } from "./types";

/**
 * Per-stroke TTSwing technique score (0..100).
 *
 * Documented, testable formula. Four bounded components, each in 0..100, combined
 * with fixed weights:
 *
 *   smoothness           (35%) = 100 * features.smoothness                 (0..1)
 *   orientationSteadiness(25%) = 100 * clamp(1 - angleStdDeg / 30, 0, 1)
 *   estimateConfidence   (20%) = 100 * meanConfidence
 *   jerkControl          (20%) = 100 * clamp(1 - jerk / 3000, 0, 1)
 *
 * This measures MOTION QUALITY (smoothness, blade steadiness, estimate reliability
 * and jerk), NOT correctness against a technique template. A real "form vs coach"
 * score requires a labelled reference, which does not exist yet. When there is no
 * valid orientation estimate the score is `null`.
 */
export function computeTechniqueScore(
  features: StrokeFeatures,
  kinematics: StrokeKinematics
): TechniqueScore {
  const notes: string[] = [];

  if (!Number.isFinite(kinematics.meanConfidence) || kinematics.meanConfidence <= 0) {
    return {
      total: null,
      components: {
        smoothness: null,
        orientationSteadiness: null,
        estimateConfidence: null,
        jerkControl: null,
      },
      notes: ["تخمین وضعیت معتبری برای این ضربه موجود نیست؛ امتیاز تکنیک محاسبه نمی‌شود."],
    };
  }

  const smoothness = clamp01(features.smoothness) * 100;
  const orientationSteadiness = clamp01(1 - kinematics.angleStdDeg / 30) * 100;
  const estimateConfidence = clamp01(kinematics.meanConfidence) * 100;
  const jerkControl = clamp01(1 - features.jerk / 3000) * 100;

  const total =
    0.35 * smoothness + 0.25 * orientationSteadiness + 0.2 * estimateConfidence + 0.2 * jerkControl;

  notes.push(
    "امتیاز بر پایهٔ روانی حرکت، پایداری زاویه صفحه، کنترل ضربه‌پذیری (Jerk) و اطمینان تخمین است."
  );
  if (kinematics.quality !== "RELIABLE") {
    notes.push("کیفیت تخمین وضعیت کامل نیست؛ امتیاز را با احتیاط تفسیر کنید.");
  }
  if (features.smoothness < 0.4) notes.push("حرکت ناهموار است؛ اجرای روان‌تر امتیاز را بالا می‌برد.");
  if (kinematics.angleStdDeg > 15) notes.push("زاویه صفحه در طول حرکت نوسان زیادی دارد.");

  return {
    total: round(total, 1),
    components: {
      smoothness: round(smoothness, 1),
      orientationSteadiness: round(orientationSteadiness, 1),
      estimateConfidence: round(estimateConfidence, 1),
      jerkControl: round(jerkControl, 1),
    },
    notes,
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function round(v: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
