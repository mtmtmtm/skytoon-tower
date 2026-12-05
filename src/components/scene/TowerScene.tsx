"use client";

import React, { ComponentRef, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_COLS,
  MIN_FLOOR,
  TILE_WIDTH,
  TOWER_DEPTH,
  floorToWorldY,
  getMaxUnlockedFloor,
} from "@/game/constants";
import type { CameraPreset } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getSkyPalette } from "./CartoonMaterials";
import { EnvironmentBackdrop } from "./EnvironmentBackdrop";
import { RoomModels } from "./RoomModels";
import { LiftModels } from "./LiftModels";
import { AgentsRenderer } from "./AgentsRenderer";
import { BuildGhost } from "./BuildGhost";

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso_right: { pos: [25, 22, 34], target: [0, 7, 0] },
  iso_left: { pos: [-25, 22, 34], target: [0, 7, 0] },
  front: { pos: [0, 10, 38], target: [0, 8, 0] },
  birds_eye: { pos: [18, 38, 28], target: [0, 6, 0] },
};

/**
 * Dynamically syncs sky background, atmospheric fog, sun/moon directional shadow light,
 * and warm bounced hemisphere lighting to the game clock at 60fps without React re-renders.
 */
function SceneAtmosphere() {
  const { scene } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);

  const bgColorRef = useRef(new THREE.Color("#82d4ff"));
  const fogRef = useRef<THREE.Fog | null>(null);

  useEffect(() => {
    const fog = new THREE.Fog("#bce8ff", 68, 175);
    scene.fog = fog;
    scene.background = bgColorRef.current;
    fogRef.current = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  useFrame(() => {
    const timeMinutes = useGameStore.getState().timeMinutes;
    const sky = getSkyPalette(timeMinutes);

    bgColorRef.current.set(sky.skyColor);
    scene.background = bgColorRef.current;
    if (fogRef.current) {
      fogRef.current.color.set(sky.fogColor);
    }

    if (dirLightRef.current) {
      dirLightRef.current.position.set(
        sky.sunPosition[0],
        sky.sunPosition[1],
        sky.sunPosition[2],
      );
      dirLightRef.current.color.set(sky.sunColor);
      dirLightRef.current.intensity = sky.sunIntensity;
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(sky.hemiSkyColor);
      hemiLightRef.current.groundColor.set(sky.hemiGroundColor);
      hemiLightRef.current.intensity = sky.hemiIntensity;
    }

    if (fillLightRef.current) {
      // Gentle cutaway interior fill light stays cozy even at night
      fillLightRef.current.intensity = 0.45 + (1 - sky.nightGlow) * 0.25;
      fillLightRef.current.color.set(sky.isNight ? "#93c5fd" : "#fff7ed");
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiLightRef} args={["#d8f3ff", "#c7b299", 1.05]} />
      <directionalLight
        ref={dirLightRef}
        position={[24, 42, 28]}
        intensity={1.95}
        color="#fff8e1"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
        shadow-camera-near={5}
        shadow-camera-far={135}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={54}
        shadow-camera-bottom={-18}
      />
      {/* Warm front-left bounce light so dollhouse cutaway rooms stay crisp and readable */}
      <directionalLight
        ref={fillLightRef}
        position={[-18, 16, 32]}
        intensity={0.65}
        color="#fff7ed"
      />
    </>
  );
}

/**
 * Smooth OrbitControls & Camera Preset Animator.
 * Automatically yields control when the player drags/zooms manually.
 */
function CameraRig() {
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const cameraPresetNonce = useGameStore((s) => s.cameraPresetNonce);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const { camera } = useThree();

  const animatingRef = useRef(false);
  const goalPosRef = useRef(new THREE.Vector3(25, 22, 34));
  const goalTargetRef = useRef(new THREE.Vector3(0, 7, 0));

  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraPreset] ?? CAMERA_PRESETS.iso_right;
    goalPosRef.current.set(...preset.pos);
    goalTargetRef.current.set(...preset.target);
    animatingRef.current = true;
  }, [cameraPreset, cameraPresetNonce]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const dt = Math.min(delta, 0.1);
    const alpha = 1 - Math.exp(-6.5 * dt);

    camera.position.lerp(goalPosRef.current, alpha);
    controlsRef.current.target.lerp(goalTargetRef.current, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalPosRef.current) < 0.08 &&
      controlsRef.current.target.distanceTo(goalTargetRef.current) < 0.08
    ) {
      camera.position.copy(goalPosRef.current);
      controlsRef.current.target.copy(goalTargetRef.current);
      controlsRef.current.update();
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={12}
      maxDistance={95}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.49}
      target={[0, 7, 0]}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

/**
 * Subtle tactile build grid lines shown along the tower cutaway plane during build/demolish modes.
 */
function BuildGridOverlay() {
  const activeTool = useGameStore((s) => s.activeTool);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);

  const gridGeometry = useMemo(() => {
    const halfW = (GRID_COLS * TILE_WIDTH) / 2;
    const minY = floorToWorldY(MIN_FLOOR);
    const maxY = floorToWorldY(maxUnlockedFloor + 1);
    const z = TOWER_DEPTH / 2 + 0.04;

    const vertices: number[] = [];

    // Vertical column lines
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = -halfW + c * TILE_WIDTH;
      vertices.push(x, minY, z, x, maxY, z);
    }

    // Horizontal floor lines
    for (let f = MIN_FLOOR; f <= maxUnlockedFloor + 1; f++) {
      const y = floorToWorldY(f);
      vertices.push(-halfW, y, z, halfW, y, z);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    return geo;
  }, [maxUnlockedFloor]);

  useEffect(() => {
    return () => {
      gridGeometry.dispose();
    };
  }, [gridGeometry]);

  if (activeTool === "select") return null;

  const halfW = (GRID_COLS * TILE_WIDTH) / 2;
  const capY = floorToWorldY(maxUnlockedFloor + 1);

  return (
    <group name="build-grid-overlay">
      <lineSegments geometry={gridGeometry}>
        <lineBasicMaterial color="#ffffff" transparent opacity={0.26} />
      </lineSegments>
      {/* Subtle golden unlock height cap indicator bar */}
      <mesh position={[0, capY, TOWER_DEPTH / 2 + 0.05]}>
        <boxGeometry args={[halfW * 2, 0.07, 0.05]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.75} />
      </mesh>
    </group>
  );
}

export function TowerScene() {
  const handlePointerMissed = () => {
    const { activeTool, setSelected } = useGameStore.getState();
    if (activeTool === "select") {
      setSelected(null);
    }
  };

  return (
    <div className="relative h-full w-full select-none">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [24, 22, 34], fov: 36, near: 0.5, far: 300 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        onPointerMissed={handlePointerMissed}
      >
        <SceneAtmosphere />
        <CameraRig />
        <EnvironmentBackdrop />
        <RoomModels />
        <LiftModels />
        <AgentsRenderer />
        <BuildGhost />
        <BuildGridOverlay />
      </Canvas>
    </div>
  );
}

export default TowerScene;
