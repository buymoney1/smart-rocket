import { describe, it, expect } from "vitest";
import {
  eulerToQuaternion,
  quatMultiply,
  createFilterState,
  stepFilter,
  computeOrientation,
  summarizeFrames,
  downsampleFrames,
  type OrientationFrame,
} from "@/lib/sensor/orientation3d";
import type { MotionSample } from "@/lib/sensor/types";

const IDENTITY: [number, number, number, number] = [0, 0, 0, 1];

function approxQuat(q: number[], expected: number[], eps = 1e-3) {
  for (let i = 0; i < 4; i++) {
    expect(Math.abs(q[i] - expected[i])).toBeLessThan(eps);
  }
}

// --------------------------------------------------------------------------
// Quaternion math
// --------------------------------------------------------------------------
describe("eulerToQuaternion", () => {
  it("maps zero angles to the identity quaternion", () => {
    approxQuat(eulerToQuaternion(0, 0, 0), IDENTITY);
  });

  it("produces a unit-norm quaternion for arbitrary angles", () => {
    const q = eulerToQuaternion(30, 45, -60);
    const norm = Math.hypot(q[0], q[1], q[2], q[3]);
    expect(norm).toBeCloseTo(1, 5);
  });

  it("multiplying by identity is a no-op", () => {
    const q = eulerToQuaternion(10, 20, 30);
    approxQuat(quatMultiply(q, IDENTITY), q);
    approxQuat(quatMultiply(IDENTITY, q), q);
  });
});

// --------------------------------------------------------------------------
// Filter behaviour
// --------------------------------------------------------------------------
function staticStream(n: number, rateHz = 200): MotionSample[] {
  const dt = 1000 / rateHz;
  const out: MotionSample[] = [];
  for (let i = 0; i < n; i++) {
    out.push({ t: i * dt, ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
  }
  return out;
}

function saturatedStream(n: number, rateHz = 200): MotionSample[] {
  const dt = 1000 / rateHz;
  const out: MotionSample[] = [];
  for (let i = 0; i < n; i++) {
    // Very high angular rate (>= 1980 dps saturation) and large linear accel.
    out.push({ t: i * dt, ax: 3, ay: 2, az: 1.5, gx: 2200, gy: 2100, gz: 2050 });
  }
  return out;
}

describe("orientation filter", () => {
  it("reports high confidence and RELIABLE quality for a static, flat stream", () => {
    const { summary } = computeOrientation(staticStream(400));
    expect(summary.frameCount).toBe(400);
    expect(summary.meanConfidence).toBeGreaterThan(0.85);
    expect(summary.quality).toBe("RELIABLE");
    expect(summary.saturationFraction).toBe(0);
  });

  it("drops confidence and flags saturation for extreme fast motion", () => {
    const { summary } = computeOrientation(saturatedStream(200));
    expect(summary.saturationFraction).toBeGreaterThan(0);
    expect(summary.quality).toBe("UNRELIABLE");
    expect(summary.meanConfidence).toBeLessThan(0.7);
  });

  it("keeps roll/pitch near zero for a flat static device", () => {
    const { frames } = computeOrientation(staticStream(100));
    const last = frames[frames.length - 1];
    expect(Math.abs(last.rollDeg)).toBeLessThan(1);
    expect(Math.abs(last.pitchDeg)).toBeLessThan(1);
  });

  it("stepFilter marks the first sample as initialized", () => {
    const state = createFilterState();
    const f = stepFilter(state, { t: 0, ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
    expect(state.initialized).toBe(true);
    expect(Number.isFinite(f.confidence)).toBe(true);
  });
});

// --------------------------------------------------------------------------
// Summaries & downsampling
// --------------------------------------------------------------------------
describe("summarizeFrames", () => {
  it("returns an UNRELIABLE empty summary for no frames", () => {
    const s = summarizeFrames([], 0, 0);
    expect(s.frameCount).toBe(0);
    expect(s.quality).toBe("UNRELIABLE");
  });
});

describe("downsampleFrames", () => {
  it("reduces the frame count while preserving the first and last frames", () => {
    const frames: OrientationFrame[] = Array.from({ length: 200 }, (_, i) => ({
      tMs: i * 5,
      rollDeg: 0,
      pitchDeg: 0,
      yawDeg: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      confidence: 1,
      linAccelG: 0,
      gyroSaturated: false,
    }));
    const out = downsampleFrames(frames, 200, 20);
    expect(out.length).toBeLessThan(frames.length);
    expect(out[0]).toBe(frames[0]);
    expect(out[out.length - 1]).toBe(frames[frames.length - 1]);
  });

  it("handles an empty series", () => {
    expect(downsampleFrames([], 200, 20)).toEqual([]);
  });
});
