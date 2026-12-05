import { describe, it, expect } from "vitest";
import { computeTechniqueScore } from "@/lib/motion/technique-score";
import type { StrokeFeatures } from "@/lib/sensor/types";
import type { StrokeKinematics } from "@/lib/motion/types";

const features: StrokeFeatures = {
  durationMs: 300,
  peakAccelG: 1.8,
  meanAccelG: 0.6,
  rmsAccelG: 0.7,
  peakGyroDps: 300,
  meanGyroDps: 120,
  rmsGyroDps: 140,
  jerk: 500,
  smoothness: 0.7,
  peakAccelTimeMs: 150,
};

const kin: StrokeKinematics = {
  impactRollDeg: 20,
  impactPitchDeg: 30,
  startPitchDeg: 20,
  endPitchDeg: 35,
  pitchChangeDeg: 15,
  integratedYawDeg: 40,
  verticalMotion: 0.5,
  yawRatePeakDps: 200,
  angleStdDeg: 8,
  meanConfidence: 0.8,
  quality: "RELIABLE",
};

describe("computeTechniqueScore", () => {
  it("returns null total when there is no valid orientation estimate", () => {
    const res = computeTechniqueScore(features, { ...kin, meanConfidence: 0 });
    expect(res.total).toBeNull();
    expect(res.notes.length).toBeGreaterThan(0);
  });

  it("keeps the total bounded to 0..100", () => {
    const res = computeTechniqueScore(features, kin);
    expect(res.total).not.toBeNull();
    expect(res.total!).toBeGreaterThanOrEqual(0);
    expect(res.total!).toBeLessThanOrEqual(100);
  });

  it("scores a smooth, steady, low-jerk stroke higher than a jerky, wobbly one", () => {
    const good = computeTechniqueScore(
      { ...features, smoothness: 0.9, jerk: 150 },
      { ...kin, angleStdDeg: 4, meanConfidence: 0.9 }
    );
    const bad = computeTechniqueScore(
      { ...features, smoothness: 0.2, jerk: 2800 },
      { ...kin, angleStdDeg: 28, meanConfidence: 0.5, quality: "UNRELIABLE" }
    );
    expect(good.total!).toBeGreaterThan(bad.total!);
    expect(good.total!).toBeGreaterThan(70);
    expect(bad.total!).toBeLessThan(40);
  });

  it("reports bounded component values", () => {
    const res = computeTechniqueScore(features, kin);
    for (const v of Object.values(res.components)) {
      expect(v).not.toBeNull();
      expect(v!).toBeGreaterThanOrEqual(0);
      expect(v!).toBeLessThanOrEqual(100);
    }
  });
});
