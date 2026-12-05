import { describe, it, expect } from "vitest";
import {
  getTechniqueReference,
  referenceQuaternion,
  compareToTechniqueReference,
} from "@/lib/motion/technique-reference";

describe("getTechniqueReference", () => {
  it("returns an available coaching-standard reference for a known stroke type", () => {
    const ref = getTechniqueReference("forehand_loop");
    expect(ref.available).toBe(true);
    expect(ref.source).toBe("coaching_standard");
    expect(ref.roll).not.toBeNull();
    expect(ref.pitch).not.toBeNull();
    expect(ref.confidence).toBeGreaterThan(0);
    expect(ref.caveats.length).toBeGreaterThan(0);
  });

  it("returns unavailable for unknown stroke type (no fabricated angle)", () => {
    const ref = getTechniqueReference("unknown");
    expect(ref.available).toBe(false);
    expect(ref.roll).toBeNull();
    expect(ref.pitch).toBeNull();
  });
});

describe("referenceQuaternion", () => {
  it("produces a unit quaternion for an available reference and null otherwise", () => {
    const ref = getTechniqueReference("backhand_drive");
    const q = referenceQuaternion(ref);
    expect(q).not.toBeNull();
    const norm = Math.hypot(q![0], q![1], q![2], q![3]);
    expect(norm).toBeCloseTo(1, 5);

    expect(referenceQuaternion(getTechniqueReference("unknown"))).toBeNull();
  });
});

describe("compareToTechniqueReference", () => {
  it("reports WITHIN_TARGET when the actual angle matches the target", () => {
    const ref = getTechniqueReference("forehand_drive");
    const res = compareToTechniqueReference({
      strokeType: "forehand_drive",
      impactRollDeg: ref.roll!.target,
      impactPitchDeg: ref.pitch!.target,
      netYawDeg: 60,
    });
    expect(res.status).toBe("WITHIN_TARGET");
    expect(res.roll!.difference).toBe(0);
    expect(res.pitch!.within).toBe(true);
  });

  it("reports DEVIATING when the pitch is far from the target", () => {
    const ref = getTechniqueReference("forehand_drive");
    const res = compareToTechniqueReference({
      strokeType: "forehand_drive",
      impactRollDeg: ref.roll!.target,
      impactPitchDeg: ref.pitch!.target + 60,
      netYawDeg: 60,
    });
    expect(res.status).toBe("DEVIATING");
    expect(res.pitch!.within).toBe(false);
    expect(res.pitch!.difference).toBeGreaterThan(0);
  });

  it("returns REFERENCE_UNAVAILABLE for unknown stroke type", () => {
    const res = compareToTechniqueReference({
      strokeType: "unknown",
      impactRollDeg: 10,
      impactPitchDeg: 10,
      netYawDeg: 20,
    });
    expect(res.status).toBe("REFERENCE_UNAVAILABLE");
  });
});
