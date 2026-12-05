import type { MotionSample } from "@/lib/sensor/types";
import type { OrientationFrame, OrientationQuality } from "@/lib/sensor/orientation3d";
import type { StrokeKinematics } from "./types";

/**
 * Derive per-stroke kinematic descriptors from the orientation frames of the
 * stroke window. These feed the heuristic stroke classifier and the technique
 * score.
 *
 * All quantities come from real IMU data. Sign of the forehand/backhand proxy is
 * documented as an ASSUMPTION that must be validated against the physical racket;
 * a 6-axis IMU has no absolute heading.
 */

/** Rotate a 3-vector by a quaternion [x,y,z,w] (body -> world). */
function rotateByQuat(
  q: readonly [number, number, number, number],
  v: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * v.z - qz * v.y);
  const ty = 2 * (qz * v.x - qx * v.z);
  const tz = 2 * (qx * v.y - qy * v.x);
  return {
    x: v.x + qw * tx + (qy * tz - qz * ty),
    y: v.y + qw * ty + (qz * tx - qx * tz),
    z: v.z + qw * tz + (qx * ty - qy * tx),
  };
}

function std(values: number[]): number {
  if (values.length < 2) return 0;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - m) ** 2, 0) / values.length;
  return Math.sqrt(v);
}

function qualityFromConfidence(mean: number): OrientationQuality {
  return mean >= 0.7 ? "RELIABLE" : mean >= 0.45 ? "DEGRADED" : "UNRELIABLE";
}

/**
 * Compute stroke kinematics from the stroke's samples and their orientation
 * frames (1:1, chronological). `peakIndex` selects the impact frame.
 */
export function computeKinematics(
  samples: MotionSample[],
  frames: OrientationFrame[],
  peakIndex: number
): StrokeKinematics {
  const n = Math.min(samples.length, frames.length);
  if (n === 0) {
    return {
      impactRollDeg: 0,
      impactPitchDeg: 0,
      startPitchDeg: 0,
      endPitchDeg: 0,
      pitchChangeDeg: 0,
      integratedYawDeg: 0,
      verticalMotion: 0,
      yawRatePeakDps: 0,
      angleStdDeg: 0,
      meanConfidence: 0,
      quality: "UNRELIABLE",
    };
  }

  const peak = Math.max(0, Math.min(n - 1, peakIndex));
  const first = frames[0];
  const last = frames[n - 1];
  const impact = frames[peak];

  const rolls: number[] = [];
  const pitches: number[] = [];
  let integratedYawDeg = 0;
  let verticalRot = 0;
  let horizontalRot = 0;
  let yawRatePeak = 0;
  let confSum = 0;

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    rolls.push(f.rollDeg);
    pitches.push(f.pitchDeg);
    confSum += f.confidence;

    const s = samples[i];
    const world = rotateByQuat([f.qx, f.qy, f.qz, f.qw], { x: s.gx, y: s.gy, z: s.gz });
    // Rotation about the world vertical axis = world Z component.
    const vert = Math.abs(world.z);
    const horiz = Math.hypot(world.x, world.y);
    verticalRot += horiz; // rotation about horizontal axes -> up/down racket travel
    horizontalRot += vert; // rotation about vertical axis -> side-to-side travel
    if (vert > yawRatePeak) yawRatePeak = vert;

    if (i > 0) {
      const dt = (s.t - samples[i - 1].t) / 1000;
      if (dt > 0) integratedYawDeg += world.z * dt;
    }
  }

  const totalRot = verticalRot + horizontalRot;
  const verticalMotion = totalRot > 0 ? verticalRot / totalRot : 0;
  const angleStdDeg = Math.hypot(std(rolls), std(pitches));
  const meanConfidence = confSum / n;

  return {
    impactRollDeg: round(impact.rollDeg, 1),
    impactPitchDeg: round(impact.pitchDeg, 1),
    startPitchDeg: round(first.pitchDeg, 1),
    endPitchDeg: round(last.pitchDeg, 1),
    pitchChangeDeg: round(last.pitchDeg - first.pitchDeg, 1),
    integratedYawDeg: round(integratedYawDeg, 1),
    verticalMotion: round(verticalMotion, 3),
    yawRatePeakDps: round(yawRatePeak, 1),
    angleStdDeg: round(angleStdDeg, 1),
    meanConfidence: round(meanConfidence, 3),
    quality: qualityFromConfidence(meanConfidence),
  };
}

function round(v: number, dp = 2): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
