import { extractFeatures } from "@/lib/sensor/features";
import { computeOrientation } from "@/lib/sensor/orientation3d";
import type { MotionSample, StrokeSegment } from "@/lib/sensor/types";
import { REFERENCE_STATS, METRIC_LABELS_FA } from "@/lib/benchmark/reference";
import { zScore } from "@/lib/analytics/statistics";
import { computeKinematics } from "./kinematics";
import { classifyStrokeType } from "./stroke-classifier";
import { computeTechniqueScore } from "./technique-score";
import type {
  Handedness,
  LiveStrokeAnalysis,
  ReferenceHint,
  StrokeKinematics,
  TechniqueScore,
} from "./types";
import type { ClassificationResult } from "./types";

export interface AnalyzeLiveStrokeInput {
  id: number;
  /** stroke window samples (chronological; the detector's emitted window) */
  samples: MotionSample[];
  /** segment indices relative to `samples` (typically 0..n-1) */
  segment: StrokeSegment;
  handedness: Handedness;
  /** wall-clock timestamp when analysis is produced; defaults to performance.now() */
  atMs?: number;
}

/**
 * Compose a full per-stroke live analysis: features + orientation kinematics +
 * heuristic classification + technique score + reference hints + a short Persian
 * coaching report.
 *
 * Everything is computed from the real stroke window. Strokes are short (a few
 * dozen samples), so recomputing orientation here is cheap and keeps the live path
 * self-contained.
 */
export function analyzeLiveStroke(input: AnalyzeLiveStrokeInput): LiveStrokeAnalysis {
  const { samples, segment, handedness } = input;

  const features = extractFeatures(samples, segment);
  const { frames } = computeOrientation(samples);
  const kinematics = computeKinematics(samples, frames, segment.peakIndex);
  const classification = classifyStrokeType({ features, kinematics, handedness });
  const technique = computeTechniqueScore(features, kinematics);
  const reference = buildReferenceHints(features.peakGyroDps, features.peakAccelG);
  const coaching = buildCoaching(features, kinematics, classification, technique);

  return {
    id: input.id,
    atMs: input.atMs ?? nowMs(),
    peakTimeMs: segment.peakTimeMs,
    features,
    kinematics,
    classification,
    technique,
    reference,
    coaching,
  };
}

/**
 * Rough magnitude comparison against the OVERALL reference distribution. This is
 * always labelled ESTIMATED (hardware/sampling differ from the original study) and
 * is NOT a per-stroke-type comparison (no such reference exists).
 */
function buildReferenceHints(peakGyroDps: number, peakAccelG: number): ReferenceHint[] {
  const overall = REFERENCE_STATS.overall;
  const make = (metric: "peakGyroDps" | "peakAccelG", value: number): ReferenceHint => {
    const block = overall[metric];
    const mean = block.mean ?? 0;
    const std = block.std ?? 0;
    if (!block.mean) {
      return {
        metric,
        playerValue: round(value, 1),
        referenceMean: mean,
        referenceStd: std,
        zScore: 0,
        status: "INSUFFICIENT_DATA",
        note: "میانگین مرجع برای این شاخص در دسترس نیست.",
      };
    }
    return {
      metric,
      playerValue: round(value, 1),
      referenceMean: round(mean, 2),
      referenceStd: round(std, 2),
      zScore: round(zScore(value, mean, std), 2),
      status: "ESTIMATED",
      note: `${METRIC_LABELS_FA[metric]} در برابر توزیع کلی داده مرجع (تخمینی).`,
    };
  };
  return [make("peakGyroDps", peakGyroDps), make("peakAccelG", peakAccelG)];
}

function buildCoaching(
  features: LiveStrokeAnalysis["features"],
  kinematics: StrokeKinematics,
  classification: ClassificationResult,
  technique: TechniqueScore
): string {
  const parts: string[] = [];

  const confPct = Math.round(classification.confidence * 100);
  parts.push(`${classification.labelFa} تشخیص داده شد (اطمینان حدود ${confPct}٪).`);

  parts.push(
    `زاویه صفحه هنگام ضربه: Roll ${kinematics.impactRollDeg.toFixed(0)}° / Pitch ${kinematics.impactPitchDeg.toFixed(0)}°. اوج سرعت زاویه‌ای ${Math.round(features.peakGyroDps)} dps و اوج شتاب ${features.peakAccelG.toFixed(1)} g.`
  );

  if (kinematics.quality === "UNRELIABLE") {
    parts.push("توجه: کیفیت تخمین زاویه پایین است؛ نتیجه را با احتیاط تفسیر کنید.");
  } else if (kinematics.quality === "DEGRADED") {
    parts.push("کیفیت تخمین زاویه متوسط است؛ برای دقت بیشتر دستگاه را کالیبره کنید.");
  }

  // Pick the single weakest dimension and give one concrete, data-grounded fix.
  const comps: Array<{ key: string; value: number | null }> = [
    { key: "smoothness", value: technique.components.smoothness },
    { key: "orientationSteadiness", value: technique.components.orientationSteadiness },
    { key: "jerkControl", value: technique.components.jerkControl },
    { key: "estimateConfidence", value: technique.components.estimateConfidence },
  ];
  const weakest = comps
    .filter((c): c is { key: string; value: number } => c.value !== null)
    .sort((a, b) => a.value - b.value)[0];

  if (weakest) {
    if (weakest.key === "smoothness" && weakest.value < 60) {
      parts.push("پیشنهاد: حرکت را روان‌تر و با شتاب تدریجی اجرا کنید؛ از تغییر مسیر ناگهانی پرهیز کنید.");
    } else if (weakest.key === "orientationSteadiness" && weakest.value < 60) {
      parts.push("پیشنهاد: زاویه صفحه راکت را در طول ضربه ثابت‌تر نگه دارید تا کنترل زاویه بهتر شود.");
    } else if (weakest.key === "jerkControl" && weakest.value < 60) {
      parts.push("پیشنهاد: تماس و شتاب انتهایی را نرم‌تر کنید تا ضربه کنترل‌شده‌تر شود.");
    } else if (weakest.key === "estimateConfidence" && weakest.value < 60) {
      parts.push("پیشنهاد: پیش از تمرین، دستگاه را بی‌حرکت کالیبره و از حرکات بسیار سریع و اشباع‌کننده پرهیز کنید.");
    } else {
      parts.push("الگوی حرکتی این ضربه متعادل ارزیابی شد.");
    }
  }

  if (classification.type === "unknown") {
    parts.push("نوع ضربه با اطمینان کافی مشخص نشد؛ برای طبقه‌بندی دقیق‌تر به داده آموزشی برچسب‌خورده نیاز است.");
  }

  return parts.join(" ");
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function round(v: number, dp = 2): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
