import { detectStrokes } from "@/lib/sensor/detection";
import { extractFeatures } from "@/lib/sensor/features";
import { classifySwingMode } from "@/lib/sensor/classify";
import { analyzeHealth } from "@/lib/sensor/health";
import { computeScores, type ScoreBreakdown } from "@/lib/analytics/scoring";
import { compareToReference, type MetricComparison, type SessionAggregate } from "@/lib/benchmark/comparison";
import { generateInsights, type Insight } from "@/lib/coaching/insights";
import { mean } from "@/lib/analytics/statistics";
import type { MotionSample, SensorHealth, StrokeFeatures } from "@/lib/sensor/types";

export const ALGORITHM_VERSION = "ttswing-engine-1.0.0";

export interface ProcessedStroke extends StrokeFeatures {
  strokeIndex: number;
  timestampMs: number;
  strokeType: string;
  confidence: number;
  qualityFlags: string[];
}

export interface PipelineResult {
  algorithmVersion: string;
  sampleCount: number;
  strokeCount: number;
  health: SensorHealth;
  strokes: ProcessedStroke[];
  aggregate: SessionAggregate;
  comparisons: MetricComparison[];
  scores: ScoreBreakdown;
  insights: Insight[];
  modeDistribution: Record<string, number>;
}

/**
 * Full processing chain:
 * samples -> detection -> per-stroke features -> mode classification ->
 * aggregate -> reference comparison -> scoring -> coaching insights -> health.
 * Pure and deterministic (no LLM, no randomness) so it is unit-testable.
 */
export function processSession(
  samples: MotionSample[],
  samplingRateHz: number
): PipelineResult {
  const segments = detectStrokes(samples);

  const strokes: ProcessedStroke[] = segments.map((seg, index) => {
    const features = extractFeatures(samples, seg);
    const classification = classifySwingMode(features);

    const qualityFlags: string[] = [];
    if (classification.confidence < 0.5) qualityFlags.push("LOW_CONFIDENCE");
    if (features.peakAccelG >= 15.5) qualityFlags.push("ACCEL_SATURATED");
    if (features.peakGyroDps >= 1980) qualityFlags.push("GYRO_SATURATED");

    return {
      ...features,
      strokeIndex: index,
      timestampMs: seg.startTimeMs,
      strokeType: classification.label,
      confidence: classification.confidence,
      qualityFlags,
    };
  });

  const aggregate = aggregateFromStrokes(strokes);
  const comparisons = compareToReference(aggregate);
  const scores = computeScores(strokes);

  const modeDistribution: Record<string, number> = {};
  for (const s of strokes) {
    modeDistribution[s.strokeType] = (modeDistribution[s.strokeType] ?? 0) + 1;
  }

  const insights = generateInsights(scores, comparisons, modeDistribution);
  const health = analyzeHealth(samples, samplingRateHz);

  return {
    algorithmVersion: ALGORITHM_VERSION,
    sampleCount: samples.length,
    strokeCount: strokes.length,
    health,
    strokes,
    aggregate,
    comparisons,
    scores,
    insights,
    modeDistribution,
  };
}

export function aggregateFromStrokes(strokes: StrokeFeatures[]): SessionAggregate {
  if (strokes.length === 0) {
    return {
      strokeCount: 0,
      peakAccelG: 0,
      meanAccelG: 0,
      peakGyroDps: 0,
      meanGyroDps: 0,
    };
  }
  return {
    strokeCount: strokes.length,
    peakAccelG: round(mean(strokes.map((s) => s.peakAccelG))),
    meanAccelG: round(mean(strokes.map((s) => s.meanAccelG))),
    peakGyroDps: round(mean(strokes.map((s) => s.peakGyroDps))),
    meanGyroDps: round(mean(strokes.map((s) => s.meanGyroDps))),
  };
}

function round(v: number, dp = 3): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
