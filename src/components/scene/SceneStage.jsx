// Canvas, lighting and floor shared by every 3D track scene, so the
// single-track and overlay views stay visually identical.
import React from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid, ContactShadows } from '@react-three/drei';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';

/** R3F canvas with the app's DPR cap and an exportable drawing buffer. */
export function SceneCanvas({ camera, children }) {
  const graphics = useGraphicsQuality();
  return (
    <Canvas
      dpr={[1, graphics.maxDpr]}
      gl={{ preserveDrawingBuffer: true }}
      camera={{ position: camera.position, fov: camera.fov, near: camera.near, far: camera.far }}
    >
      {children}
    </Canvas>
  );
}

/** Ambient fill plus key and rim lights scaled to the track's size. */
export function SceneLights({ diag }) {
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[diag * 0.6, diag * 0.9, diag * 0.35]} intensity={1.15} />
      <directionalLight position={[-diag * 0.5, diag * 0.4, -diag * 0.4]} intensity={0.35} />
    </>
  );
}

/** Fading infinite grid with contact shadows when the quality tier allows. */
export function SceneFloor({ diag, gridY, shadowY, shadowOpacity }) {
  const graphics = useGraphicsQuality();
  return (
    <>
      <Grid
        position={[0, gridY, 0]}
        args={[diag * 3, diag * 3]}
        cellSize={diag * 0.05}
        cellThickness={0.5}
        cellColor="#242428"
        sectionSize={diag * 0.25}
        sectionThickness={1}
        sectionColor="#3a3a42"
        fadeDistance={diag * 2.6}
        fadeStrength={1.2}
        infiniteGrid
      />
      {graphics.shadows && <ContactShadows position={[0, shadowY, 0]} opacity={shadowOpacity} scale={diag * 2.4} blur={2.2} far={diag * 0.6} />}
    </>
  );
}
