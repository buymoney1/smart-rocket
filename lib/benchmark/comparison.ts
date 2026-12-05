import { REFERENCE_STATS, type MetricKey, type StatBlock } from "./reference";
import { mean, normalCdf, zScore } from "@/lib/analytics/statistics";

export type ComparisonStatus =
  | "VALID"
  | "ESTIMATED"
  | "INSUFFICIENT_DATA"
  | "NOT_COMPATIBLE";

export interface SessionAggregate {
  strokeCount: number;
  peakAccelG: number;
  meanAccelG: number;
  peakGyroDps: number;
  meanGyroDps: number;
}

export interface MetricComparison {
  metric: MetricKey;
  playerValue: number | null;
  referenceMean: number | null;
  referenceStd: number | null;
  referenceP10: number | null;
  referenceP90: number | null;
  absoluteDifference: number | null;
  percentageDifference: number | null;
  zScore: number | null;
  percentile: number | null;
  status: ComparisonStatus;
  confidence: number;
  note: string;
}

const METRICS: MetricKey[] = ["peakAccelG", "meanAccelG", "peakGyroDps", "meanGyroDps"];
const MIN_STROKES_FOR_COMPARISON = 5;

/**
 * Compare a player's session aggregate against the overall TTSWING reference
 * distribution. Because the player's hardware and sampling differ from the
 * original study, computed comparisons are labelled ESTIMATED (never VALID) even
 * when statistically resolvable; this keeps the confidence honest.
 */
export function compareToReference(agg: SessionAggregate): MetricComparison[] {
  const overall = REFERENCE_STATS.overall;

  if (agg.strokeCount < MIN_STROKES_FOR_COMPARISON) {
    return METRICS.map((metric) => ({
      metric,
      playerValue: null,
      referenceMean: overall[metric].mean,
      referenceStd: overall[metric].std,
      referenceP10: overall[metric].p10,
      referenceP90: overall[metric].p90,
      absoluteDifference: null,
      percentageDifference: null,
      zScore: null,
      percentile: null,
      status: "INSUFFICIENT_DATA" as const,
      confidence: 0,
      note: `برای مقایسه معتبر حداقل ${MIN_STROKES_FOR_COMPARISON} ضربه لازم است.`,
    }));
  }

  return METRICS.map((metric) => {
    const playerValue = agg[metric];
    const block = overall[metric] as StatBlock;
    const refMean = block.mean ?? 0;
    const refStd = block.std ?? 0;
    const z = zScore(playerValue, refMean, refStd);
    const percentile = normalCdf(z) * 100;
    const absDiff = playerValue - refMean;
    const pctDiff = refMean !== 0 ? (absDiff / refMean) * 100 : null;

    // Confidence: grows with stroke count, capped because hardware differs.
    const confidence = clamp(0.35 + 0.015 * agg.strokeCount, 0.35, 0.75);

    return {
      metric,
      playerValue: round(playerValue),
      referenceMean: refMean,
      referenceStd: refStd,
      referenceP10: block.p10,
      referenceP90: block.p90,
      absoluteDifference: round(absDiff),
      percentageDifference: pctDiff === null ? null : round(pctDiff, 1),
      zScore: round(z),
      percentile: round(percentile, 1),
      status: "ESTIMATED" as const,
      confidence: round(confidence, 2),
      note: "محاسبه تقریبی؛ سخت‌افزار و نرخ نمونه‌برداری با مطالعه مرجع متفاوت است.",
    };
  });
}

function round(v: number, dp = 2): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
