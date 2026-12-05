import {
  getModeCentroids,
  getOverallStd,
} from "@/lib/benchmark/reference";
import type { StrokeFeatures, SwingModeClassification } from "./types";

/**
 * Nearest-centroid swing-mode classifier.
 *
 * IMPORTANT: The TTSWING reference dataset has NO stroke-type labels
 * (forehand/backhand/loop/...). It only distinguishes three swing modes
 * ("swing in the air", "full power stroke", "stable hitting"). This classifier
 * therefore predicts the SWING MODE, not the stroke type. It is grounded in the
 * real per-mode feature centroids; confidence is a softmax over standardised
 * distances and shrinks when the sample sits between clusters.
 */
export function classifySwingMode(features: {
  peakAccelG: number;
  meanAccelG: number;
  peakGyroDps: number;
  meanGyroDps: number;
}): SwingModeClassification {
  const centroids = getModeCentroids();
  const std = getOverallStd();
  const vector = [
    features.peakAccelG,
    features.meanAccelG,
    features.peakGyroDps,
    features.meanGyroDps,
  ];

  const entries = Object.values(centroids);
  if (entries.length === 0) {
    return { label: "unknown", confidence: 0 };
  }

  const distances = entries.map((c) => {
    let sum = 0;
    for (let d = 0; d < vector.length; d++) {
      const z = (vector[d] - c.vector[d]) / std[d];
      sum += z * z;
    }
    return Math.sqrt(sum);
  });

  // Softmax over negative distances (temperature 1) -> confidence.
  const exps = distances.map((d) => Math.exp(-d));
  const total = exps.reduce((a, b) => a + b, 0) || 1;
  let best = 0;
  for (let i = 1; i < exps.length; i++) if (exps[i] > exps[best]) best = i;

  const label = entries[best].label as SwingModeClassification["label"];
  const confidence = exps[best] / total;

  return { label, confidence: round(confidence, 3) };
}

function round(v: number, dp = 3): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
