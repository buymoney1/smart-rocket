"use client";

import { forwardRef } from "react";
import { RoundedBox } from "@react-three/drei";
import type { Group } from "three";

/**
 * A stylised-but-realistic table-tennis racket built from primitives.
 *
 * Local frame convention:
 * - Blade lies in the XY plane; the playing surface normal points along +Z.
 * - Handle extends along -Y (downwards from the blade).
 * Quaternions from the IMU are applied to this group directly (see RacketScene),
 * so the racket's local axes are treated as the sensor axes. A fixed mechanical
 * mounting offset can be added later via calibration.
 */
export const RacketModel = forwardRef<Group, { tint?: "red_black" | "reference" }>(
  function RacketModel({ tint = "red_black" }, ref) {
    const reference = tint === "reference";

    return (
      <group ref={ref}>
        {/* Blade edge (wooden rim) */}
        <RoundedBox args={[0.66, 0.82, 0.052]} radius={0.09} smoothness={4} position={[0, 0.16, 0]}>
          <meshStandardMaterial color={reference ? "#3b82f6" : "#b58b5a"} roughness={0.7} metalness={0.05} />
        </RoundedBox>

        {/* Wood ply (slightly smaller, visible at the edge) */}
        <RoundedBox args={[0.63, 0.79, 0.058]} radius={0.09} smoothness={4} position={[0, 0.16, 0]}>
          <meshStandardMaterial color="#c99a63" roughness={0.6} />
        </RoundedBox>

        {/* Red rubber (front, +Z) */}
        <RoundedBox args={[0.6, 0.76, 0.012]} radius={0.085} smoothness={4} position={[0, 0.16, 0.035]}>
          <meshStandardMaterial color={reference ? "#2563eb" : "#c0392b"} roughness={0.95} />
        </RoundedBox>

        {/* Black rubber (back, -Z) */}
        <RoundedBox args={[0.6, 0.76, 0.012]} radius={0.085} smoothness={4} position={[0, 0.16, -0.035]}>
          <meshStandardMaterial color={reference ? "#1e40af" : "#141414"} roughness={0.95} />
        </RoundedBox>

        {/* Handle (flare shape approximated with two stacked boxes) */}
        <RoundedBox args={[0.13, 0.36, 0.07]} radius={0.03} smoothness={4} position={[0, -0.42, 0]}>
          <meshStandardMaterial color={reference ? "#60a5fa" : "#6b4a2b"} roughness={0.75} />
        </RoundedBox>

        {/* Handle cap */}
        <RoundedBox args={[0.14, 0.06, 0.075]} radius={0.02} smoothness={3} position={[0, -0.62, 0]}>
          <meshStandardMaterial color={reference ? "#3b82f6" : "#4e3520"} roughness={0.7} />
        </RoundedBox>

        {/* Surface-normal indicator along +Z (direction the red face points) */}
        {!reference && (
          <mesh position={[0, 0.16, 0.06]}>
            <coneGeometry args={[0.03, 0.09, 16]} />
            <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.5} />
          </mesh>
        )}
      </group>
    );
  }
);
