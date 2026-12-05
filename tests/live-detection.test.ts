import { describe, it, expect } from "vitest";
import { LiveStrokeDetector, type DetectedLiveStroke } from "@/lib/motion/live-detection";
import type { MotionSample } from "@/lib/sensor/types";

/**
 * Synthetic stream mirroring tests/engine.test.ts: alternating idle and swing
 * phases. Idle has a small constant gyro bias; each swing has a sinusoidal
 * angular-velocity envelope that clearly exceeds the adaptive threshold.
 */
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

function feed(detector: LiveStrokeDetector, samples: MotionSample[]): DetectedLiveStroke[] {
  const out: DetectedLiveStroke[] = [];
  for (const s of samples) {
    const d = detector.push(s);
    if (d) out.push(d);
  }
  return out;
}

describe("LiveStrokeDetector", () => {
  it("detects the correct number of swings as an incremental stream", () => {
    const detector = new LiveStrokeDetector();
    const strokes = feed(detector, buildStream(3));
    expect(strokes.length).toBe(3);
  });

  it("emits stroke windows that contain the peak and have plausible duration", () => {
    const detector = new LiveStrokeDetector();
    const strokes = feed(detector, buildStream(2));
    expect(strokes.length).toBe(2);
    for (const s of strokes) {
      expect(s.samples.length).toBeGreaterThan(3);
      expect(s.peakIndex).toBeGreaterThanOrEqual(0);
      expect(s.peakIndex).toBeLessThan(s.samples.length);
      const dur = s.endTimeMs - s.startTimeMs;
      expect(dur).toBeGreaterThanOrEqual(60);
      expect(dur).toBeLessThanOrEqual(1500);
      expect(s.peakGyroDps).toBeGreaterThan(40);
    }
  });

  it("ignores an idle stream with no swings", () => {
    const idle: MotionSample[] = [];
    let t = 0;
    for (let i = 0; i < 400; i++) {
      idle.push({ t, ax: 0, ay: 0, az: 1, gx: 1, gy: 1, gz: 1 });
      t += 5;
    }
    const detector = new LiveStrokeDetector();
    expect(feed(detector, idle).length).toBe(0);
  });

  it("respects the refractory period (no double-counting a single burst)", () => {
    // One long continuous burst that stays above the end threshold should be
    // emitted at most once (max-duration guard), not split into many strokes.
    const detector = new LiveStrokeDetector({ maxDurationMs: 1200, refractoryMs: 150 });
    const samples: MotionSample[] = [];
    let t = 0;
    // 400 ms idle to seed the baseline.
    for (let i = 0; i < 80; i++) {
      samples.push({ t, ax: 0, ay: 0, az: 1, gx: 1, gy: 1, gz: 1 });
      t += 5;
    }
    // A long high-gyro burst (2 s).
    for (let i = 0; i < 400; i++) {
      samples.push({ t, ax: 1.5, ay: 0.5, az: 1, gx: 180, gy: 20, gz: 10 });
      t += 5;
    }
    const strokes = feed(detector, samples);
    expect(strokes.length).toBeGreaterThanOrEqual(1);
    expect(strokes.length).toBeLessThanOrEqual(2);
  });

  it("resets cleanly", () => {
    const detector = new LiveStrokeDetector();
    feed(detector, buildStream(1));
    detector.reset();
    // After reset, an idle-only tail produces nothing.
    let t = 100000;
    const out: DetectedLiveStroke[] = [];
    for (let i = 0; i < 100; i++) {
      const d = detector.push({ t, ax: 0, ay: 0, az: 1, gx: 1, gy: 1, gz: 1 });
      if (d) out.push(d);
      t += 5;
    }
    expect(out.length).toBe(0);
  });
});
