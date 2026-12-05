import { describe, it, expect } from "vitest";
import { parseImuDataView } from "@/lib/racketBle";
import { detectStrokes } from "@/lib/sensor/detection";
import { extractFeatures } from "@/lib/sensor/features";
import { analyzeHealth } from "@/lib/sensor/health";
import { classifySwingMode } from "@/lib/sensor/classify";
import { computeScores } from "@/lib/analytics/scoring";
import { compareToReference } from "@/lib/benchmark/comparison";
import { processSession } from "@/lib/analytics/pipeline";
import { movingAverage, magnitude } from "@/lib/sensor/filtering";
import type { MotionSample } from "@/lib/sensor/types";

// --------------------------------------------------------------------------
// Packet parsing (unit conversion)
// --------------------------------------------------------------------------
describe("parseImuDataView", () => {
  it("decodes a 16-byte little-endian packet to physical units", () => {
    const buf = Buffer.alloc(16);
    buf.writeUInt32LE(12345, 0);
    buf.writeInt16LE(2048, 4); // ax: +-16g -> 2048 LSB/g => 1g
    buf.writeInt16LE(0, 6);
    buf.writeInt16LE(2048, 8); // az: 1g
    buf.writeInt16LE(16384, 10); // gx: 1000 dps
    buf.writeInt16LE(0, 12);
    buf.writeInt16LE(0, 14);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

    const parsed = parseImuDataView(view);
    expect(parsed).not.toBeNull();
    expect(parsed!.timestampMs).toBe(12345);
    expect(parsed!.axG).toBeCloseTo(1, 3);
    expect(parsed!.azG).toBeCloseTo(1, 3);
    expect(parsed!.gxDps).toBeCloseTo(1000, 1);
    expect(parsed!.accelMagnitudeG).toBeCloseTo(Math.SQRT2, 3);
  });

  it("rejects short packets", () => {
    const buf = Buffer.alloc(8);
    const view = new DataView(buf.buffer);
    expect(parseImuDataView(view)).toBeNull();
  });
});

// --------------------------------------------------------------------------
// Filtering helpers
// --------------------------------------------------------------------------
describe("filtering", () => {
  it("computes 3D magnitude", () => {
    expect(magnitude(3, 4, 0)).toBe(5);
  });
  it("moving average smooths a spike", () => {
    const out = movingAverage([0, 0, 100, 0, 0], 3);
    expect(out[2]).toBeLessThan(100);
    expect(out[2]).toBeGreaterThan(0);
  });
});

// --------------------------------------------------------------------------
// Synthetic stream generator
// --------------------------------------------------------------------------
function buildStream(numSwings: number, rateHz = 200): MotionSample[] {
  const samples: MotionSample[] = [];
  let t = 0;
  const dt = 1000 / rateHz;
  const idleMs = 600;
  const swingMs = 300;

  const pushIdle = () => {
    const count = Math.round(idleMs / dt);
    for (let i = 0; i < count; i++) {
      samples.push({ t, ax: 0, ay: 0, az: 1, gx: 2, gy: -1, gz: 1 });
      t += dt;
    }
  };

  pushIdle();
  for (let s = 0; s < numSwings; s++) {
    const count = Math.round(swingMs / dt);
    for (let i = 0; i < count; i++) {
      const phase = i / (count - 1);
      const env = Math.sin(Math.PI * phase);
      samples.push({
        t,
        ax: 1.2 * env * Math.sin(2 * Math.PI * phase),
        ay: 0.4 * env,
        az: 1,
        gx: 160 * env,
        gy: 40 * env,
        gz: -30 * env,
      });
      t += dt;
    }
    pushIdle();
  }
  return samples;
}

// --------------------------------------------------------------------------
// Stroke detection
// --------------------------------------------------------------------------
describe("detectStrokes", () => {
  it("detects the correct number of swings", () => {
    const stream = buildStream(3);
    const segs = detectStrokes(stream);
    expect(segs.length).toBe(3);
    for (const seg of segs) {
      expect(seg.endIndex).toBeGreaterThan(seg.startIndex);
      expect(seg.endTimeMs - seg.startTimeMs).toBeGreaterThan(60);
    }
  });

  it("returns nothing for an empty idle stream", () => {
    const idle: MotionSample[] = [];
    let t = 0;
    for (let i = 0; i < 200; i++) {
      idle.push({ t, ax: 0, ay: 0, az: 1, gx: 1, gy: 1, gz: 1 });
      t += 5;
    }
    expect(detectStrokes(idle).length).toBe(0);
  });
});

// --------------------------------------------------------------------------
// Feature extraction
// --------------------------------------------------------------------------
describe("extractFeatures", () => {
  it("produces finite features with plausible peaks", () => {
    const stream = buildStream(1);
    const seg = detectStrokes(stream)[0];
    const f = extractFeatures(stream, seg);
    expect(f.durationMs).toBeGreaterThan(0);
    expect(f.peakGyroDps).toBeGreaterThan(50);
    expect(f.peakAccelG).toBeGreaterThan(0);
    expect(Number.isFinite(f.jerk)).toBe(true);
    expect(f.smoothness).toBeGreaterThanOrEqual(0);
    expect(f.smoothness).toBeLessThanOrEqual(1);
  });
});

// --------------------------------------------------------------------------
// Sensor health
// --------------------------------------------------------------------------
describe("analyzeHealth", () => {
  it("estimates sampling rate close to expected for a clean stream", () => {
    const stream = buildStream(2);
    const h = analyzeHealth(stream, 200);
    expect(h.sampleCount).toBe(stream.length);
    expect(h.estimatedRateHz).toBeGreaterThan(180);
    expect(h.estimatedRateHz).toBeLessThan(220);
  });
});

// --------------------------------------------------------------------------
// Classification
// --------------------------------------------------------------------------
describe("classifySwingMode", () => {
  it("returns a known mode label with bounded confidence", () => {
    const c = classifySwingMode({
      peakAccelG: 1.31,
      meanAccelG: 0.86,
      peakGyroDps: 148,
      meanGyroDps: 85,
    });
    expect(c.label).toBe("swing_in_air");
    expect(c.confidence).toBeGreaterThan(0);
    expect(c.confidence).toBeLessThanOrEqual(1);
  });
});

// --------------------------------------------------------------------------
// Scoring
// --------------------------------------------------------------------------
describe("computeScores", () => {
  it("returns insufficient scores for an empty session", () => {
    const s = computeScores([]);
    expect(s.overall).toBeNull();
    expect(s.forehand).toBeNull();
  });

  it("gives higher consistency for uniform strokes than varied ones", () => {
    const uniform = Array.from({ length: 6 }, () => ({
      durationMs: 250,
      peakAccelG: 1.2,
      meanAccelG: 0.5,
      rmsAccelG: 0.6,
      peakGyroDps: 120,
      meanGyroDps: 60,
      rmsGyroDps: 70,
      jerk: 200,
      smoothness: 0.6,
      peakAccelTimeMs: 100,
    }));
    const varied = uniform.map((s, i) => ({
      ...s,
      peakGyroDps: 50 + i * 80,
      peakAccelG: 0.4 + i * 0.5,
    }));
    const a = computeScores(uniform);
    const b = computeScores(varied);
    expect(a.movementConsistency!).toBeGreaterThan(b.movementConsistency!);
  });
});

// --------------------------------------------------------------------------
// Reference comparison
// --------------------------------------------------------------------------
describe("compareToReference", () => {
  it("marks insufficient data for too few strokes", () => {
    const res = compareToReference({
      strokeCount: 1,
      peakAccelG: 1,
      meanAccelG: 0.5,
      peakGyroDps: 120,
      meanGyroDps: 60,
    });
    expect(res.every((r) => r.status === "INSUFFICIENT_DATA")).toBe(true);
  });

  it("estimates comparisons for enough strokes", () => {
    const res = compareToReference({
      strokeCount: 12,
      peakAccelG: 1,
      meanAccelG: 0.5,
      peakGyroDps: 120,
      meanGyroDps: 60,
    });
    expect(res.every((r) => r.status === "ESTIMATED")).toBe(true);
    expect(res[0].zScore).not.toBeNull();
  });
});

// --------------------------------------------------------------------------
// Full pipeline
// --------------------------------------------------------------------------
describe("processSession", () => {
  it("runs the full chain without errors", () => {
    const stream = buildStream(4);
    const result = processSession(stream, 200);
    expect(result.strokeCount).toBe(4);
    expect(result.strokes[0].strokeType).toBeTruthy();
    expect(result.scores.overall).not.toBeNull();
    expect(result.insights.length).toBeGreaterThan(0);
    expect(result.comparisons.length).toBe(4);
  });
});
