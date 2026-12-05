import { describe, it, expect } from "vitest";
import { classifyStrokeType } from "@/lib/motion/stroke-classifier";
import type { StrokeFeatures } from "@/lib/sensor/types";
import type { StrokeKinematics } from "@/lib/motion/types";

const baseFeatures: StrokeFeatures = {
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

const baseKin: StrokeKinematics = {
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

function run(features: Partial<StrokeFeatures>, kin: Partial<StrokeKinematics>, handedness: "RIGHT" | "LEFT" | "UNKNOWN" = "RIGHT") {
  return classifyStrokeType({
    features: { ...baseFeatures, ...features },
    kinematics: { ...baseKin, ...kin },
    handedness,
  });
}

describe("classifyStrokeType", () => {
  it("infers forehand vs backhand from the sign of the vertical rotation", () => {
    const fh = run({ peakGyroDps: 260 }, { verticalMotion: 0.2, integratedYawDeg: 40 });
    const bh = run({ peakGyroDps: 260 }, { verticalMotion: 0.2, integratedYawDeg: -40 });
    expect(fh.type).toBe("forehand_drive");
    expect(bh.type).toBe("backhand_drive");
  });

  it("reverses the sign convention for a left-handed player", () => {
    const left = run({ peakGyroDps: 260 }, { verticalMotion: 0.2, integratedYawDeg: -40 }, "LEFT");
    expect(left.type).toBe("forehand_drive");
  });

  it("classifies a fast vertical-dominant motion as a loop", () => {
    const res = run({ peakGyroDps: 470 }, { verticalMotion: 0.7, integratedYawDeg: 40, pitchChangeDeg: 30 });
    expect(res.type).toBe("forehand_loop");
  });

  it("classifies a slow short low-accel motion as a block", () => {
    const res = run({ peakGyroDps: 80, durationMs: 150, peakAccelG: 1.2 }, { verticalMotion: 0.2 });
    expect(res.type).toBe("block");
  });

  it("classifies an explosive motion as a smash", () => {
    const res = run({ peakGyroDps: 650, peakAccelG: 3.2 }, { verticalMotion: 0.4 });
    expect(res.type).toBe("smash");
  });

  it("keeps confidence within honest bounds (0.2..0.75)", () => {
    const cases = [
      run({ peakGyroDps: 650, peakAccelG: 3.2 }, {}),
      run({ peakGyroDps: 80, durationMs: 150, peakAccelG: 1.2 }, {}),
      run({ peakGyroDps: 300 }, {}),
      run({ peakGyroDps: 300 }, { quality: "UNRELIABLE", meanConfidence: 0.3 }),
    ];
    for (const c of cases) {
      expect(c.confidence).toBeGreaterThanOrEqual(0.2);
      expect(c.confidence).toBeLessThanOrEqual(0.75);
    }
  });

  it("lowers confidence for unknown handedness / unreliable orientation", () => {
    const reliable = run({ peakGyroDps: 300 }, { verticalMotion: 0.2 });
    const unknown = run({ peakGyroDps: 300 }, { verticalMotion: 0.2 }, "UNKNOWN");
    const unreliable = run({ peakGyroDps: 300 }, { verticalMotion: 0.2, quality: "UNRELIABLE", meanConfidence: 0.3 });
    expect(unknown.confidence).toBeLessThan(reliable.confidence);
    expect(unreliable.confidence).toBeLessThan(reliable.confidence);
  });

  it("always returns a valid label and at least one reason", () => {
    const res = run({ peakGyroDps: 300 }, {});
    expect(res.labelFa.length).toBeGreaterThan(0);
    expect(res.reasons.length).toBeGreaterThan(0);
  });
});
