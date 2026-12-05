import type { MotionSample } from "./types";

const RAD2DEG = 180 / Math.PI;

export interface OrientationSeries {
  rollDeg: number[];
  pitchDeg: number[];
}

/**
 * Complementary filter for roll/pitch. Fuses the accelerometer-derived tilt
 * angle (stable at low frequency) with integrated gyroscope rate (good at high
 * frequency). Madgwick/Mahony were considered but a complementary filter is
 * sufficient for swing-plane estimation and has no tuning/initialisation
 * hazards; see TTSWING_HARDWARE_LIMITATIONS.md.
 */
export function complementaryOrientation(
  samples: MotionSample[],
  alpha = 0.98
): OrientationSeries {
  const rollDeg: number[] = [];
  const pitchDeg: number[] = [];

  let roll = 0;
  let pitch = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dt = i === 0 ? 0 : Math.max(0, (s.t - samples[i - 1].t) / 1000);

    const rollAcc = Math.atan2(s.ay, s.az) * RAD2DEG;
    const pitchAcc = Math.atan2(-s.ax, Math.hypot(s.ay, s.az)) * RAD2DEG;

    if (i === 0) {
      roll = rollAcc;
      pitch = pitchAcc;
    } else {
      roll = alpha * (roll + s.gx * dt) + (1 - alpha) * rollAcc;
      pitch = alpha * (pitch + s.gy * dt) + (1 - alpha) * pitchAcc;
    }

    rollDeg.push(roll);
    pitchDeg.push(pitch);
  }

  return { rollDeg, pitchDeg };
}
