"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, GizmoHelper, GizmoViewport, ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { RacketModel } from "./racket-model";
import type { Group } from "three";
import type { MutableRefObject } from "react";

export type Quat = [number, number, number, number];

interface RacketSceneProps {
  /** live quaternion of the player's racket, updated by ref each packet */
  quatRef: MutableRefObject<Quat>;
  /** optional reference racket quaternion (only when real reference exists) */
  referenceQuatRef?: MutableRefObject<Quat>;
  /** whether to render the second (reference) model */
  showReference?: boolean;
  /** optional adaptive smoothing factor 0..1 (higher = snappier) */
  smoothing?: number;
}

function RacketRig({
  quatRef,
  smoothing,
}: {
  quatRef: MutableRefObject<Quat>;
  smoothing: number;
}) {
  const group = useRef<Group>(null);
  const target = useRef(new THREE.Quaternion());
  const initialized = useRef(false);

  useFrame(() => {
    if (!group.current) return;
    const [x, y, z, w] = quatRef.current;
    target.current.set(x, y, z, w).normalize();
    if (!initialized.current) {
      group.current.quaternion.copy(target.current);
      initialized.current = true;
    } else {
      group.current.quaternion.slerp(target.current, smoothing);
    }
  });

  return <RacketModel ref={group} />;
}

export function RacketScene({
  quatRef,
  referenceQuatRef,
  showReference = false,
  smoothing = 0.35,
}: RacketSceneProps) {
  return (
    <Canvas camera={{ position: [1.7, 0.9, 1.9], fov: 42 }} dpr={[1, 2]} gl={{ antialias: true }}>
      <color attach="background" args={["#0b1220"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 5, 4]} intensity={1.1} castShadow />
      <directionalLight position={[-3, -2, -4]} intensity={0.4} color="#93c5fd" />
      <pointLight position={[0, 0, 3]} intensity={0.5} color="#34d399" />

      <group position={[0, 0, 0]}>
        <RacketRig quatRef={quatRef} smoothing={smoothing} />
        {showReference && referenceQuatRef && (
          <group position={[1.1, 0, 0]}>
            <RacketRig quatRef={referenceQuatRef} smoothing={smoothing} />
          </group>
        )}
      </group>

      {/* world axes: X red, Y green, Z blue */}
      <axesHelper args={[1.1]} />

      <ContactShadows position={[0, -0.9, 0]} opacity={0.35} scale={5} blur={2.4} far={2} />

      <OrbitControls enablePan={false} minDistance={1.4} maxDistance={5} enableDamping dampingFactor={0.08} />

      <GizmoHelper alignment="bottom-left" margin={[64, 64]}>
        <GizmoViewport axisColors={["#ef4444", "#22c55e", "#3b82f6"]} labelColor="#e2e8f0" />
      </GizmoHelper>
    </Canvas>
  );
}
