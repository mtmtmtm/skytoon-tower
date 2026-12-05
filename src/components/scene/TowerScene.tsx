"use client";

import React, { ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_COLS,
  GRID_ROWS,
  MIN_FLOOR,
  TILE_SIZE,
  TOWER_DEPTH,
  TOWER_WIDTH,
  floorToWorldY,
} from "@/game/constants";
import type { CameraPreset, Season } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getSkyPalette } from "./CartoonMaterials";
import { EnvironmentBackdrop } from "./EnvironmentBackdrop";
import { RoomModels } from "./RoomModels";
import { LiftModels } from "./LiftModels";
import { AgentsRenderer } from "./AgentsRenderer";
import { BuildGhost } from "./BuildGhost";
import { SceneEffects } from "./SceneEffects";

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; fov: number }
> = {
  iso_right: { pos: [28, 28, 30], target: [0, 3.2, 0], fov: 35 },
  iso_left: { pos: [-28, 28, 30], target: [0, 3.2, 0], fov: 35 },
  front: { pos: [0, 16, 38], target: [0, 4.5, 0], fov: 35 },
  birds_eye: { pos: [15, 42, 22], target: [0, 2.0, 0], fov: 35 },
  // Absolute 2D-like flat views using narrow telephoto FOV (14 deg) + exact axis alignment
  top_2d: { pos: [0, 96, 0.01], target: [0, 0, 0], fov: 14 },
  front_2d: { pos: [0, 0, 96], target: [0, 0, 0], fov: 14 },
};

/**
 * Subtle per-season atmosphere grading layered on top of the day/night sky palette.
 * Amounts are deliberately small so the bright cartoon readability is preserved.
 */
interface SeasonGrade {
  sky: string;
  skyAmt: number;
  fog: string;
  fogAmt: number;
  sun: string;
  sunAmt: number;
  sunMul: number;
  hemi: string;
  hemiAmt: number;
}

const SEASON_GRADES: Record<Season, SeasonGrade> = {
  // Fresh pastel sky with a faint blossom-pink haze
  spring: { sky: "#b9ecff", skyAmt: 0.22, fog: "#fce7f3", fogAmt: 0.28, sun: "#fff1f2", sunAmt: 0.2, sunMul: 1.0, hemi: "#fbcfe8", hemiAmt: 0.12 },
  // Vibrant saturated azure
  summer: { sky: "#2fb4ff", skyAmt: 0.26, fog: "#a5e3ff", fogAmt: 0.2, sun: "#fffbe6", sunAmt: 0.15, sunMul: 1.08, hemi: "#bae6fd", hemiAmt: 0.1 },
  // Warm golden-amber sunlight
  autumn: { sky: "#f8d39b", skyAmt: 0.18, fog: "#fde3b8", fogAmt: 0.3, sun: "#fbbf24", sunAmt: 0.38, sunMul: 1.02, hemi: "#fde68a", hemiAmt: 0.22 },
  // Crisp cool twilight
  winter: { sky: "#9fbde0", skyAmt: 0.3, fog: "#e2ecf8", fogAmt: 0.38, sun: "#dbeafe", sunAmt: 0.42, sunMul: 0.92, hemi: "#e0f2fe", hemiAmt: 0.25 },
};

const _gradeColor = new THREE.Color();

function SceneAtmosphere() {
  const { scene } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const indoorNightLightRef = useRef<THREE.PointLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);

  const bgColorRef = useRef(new THREE.Color("#82d4ff"));
  const fogRef = useRef<THREE.Fog | null>(null);

  useEffect(() => {
    const fog = new THREE.Fog("#bce8ff", 78, 260);
    scene.fog = fog;
    scene.background = bgColorRef.current;
    fogRef.current = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  // Smoothly blended season grade (eases across quarter changes instead of snapping)
  const gradeRef = useRef({
    sky: new THREE.Color(SEASON_GRADES.spring.sky),
    fog: new THREE.Color(SEASON_GRADES.spring.fog),
    sun: new THREE.Color(SEASON_GRADES.spring.sun),
    hemi: new THREE.Color(SEASON_GRADES.spring.hemi),
    skyAmt: 0,
    fogAmt: 0,
    sunAmt: 0,
    sunMul: 1,
    hemiAmt: 0,
  });

  useFrame((_, delta) => {
    const state = useGameStore.getState();
    const sky = getSkyPalette(state.timeMinutes);
    const powerFactor = 0.55 + 0.45 * (state.metrics.powerSatisfaction / 100);

    const target = SEASON_GRADES[state.metrics.season ?? "spring"] ?? SEASON_GRADES.spring;
    const g = gradeRef.current;
    const k = Math.min(1, Math.min(delta, 0.1) * 1.2);
    g.sky.lerp(_gradeColor.set(target.sky), k);
    g.fog.lerp(_gradeColor.set(target.fog), k);
    g.sun.lerp(_gradeColor.set(target.sun), k);
    g.hemi.lerp(_gradeColor.set(target.hemi), k);
    g.skyAmt += (target.skyAmt - g.skyAmt) * k;
    g.fogAmt += (target.fogAmt - g.fogAmt) * k;
    g.sunAmt += (target.sunAmt - g.sunAmt) * k;
    g.sunMul += (target.sunMul - g.sunMul) * k;
    g.hemiAmt += (target.hemiAmt - g.hemiAmt) * k;
    // Seasonal tint fades back at night so evening/night palettes stay legible
    const dayWeight = 1 - sky.nightGlow * 0.7;

    bgColorRef.current.set(sky.skyColor).lerp(g.sky, g.skyAmt * dayWeight);
    scene.background = bgColorRef.current;
    if (fogRef.current) {
      fogRef.current.color.set(sky.fogColor).lerp(g.fog, g.fogAmt * dayWeight);
    }

    if (dirLightRef.current) {
      dirLightRef.current.position.set(
        sky.sunPosition[0],
        sky.sunPosition[1],
        sky.sunPosition[2],
      );
      dirLightRef.current.color.set(sky.sunColor).lerp(g.sun, g.sunAmt * dayWeight);
      dirLightRef.current.intensity = sky.sunIntensity * (1 + (g.sunMul - 1) * dayWeight);
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(sky.hemiSkyColor).lerp(g.hemi, g.hemiAmt * dayWeight);
      hemiLightRef.current.groundColor.set(sky.hemiGroundColor);
      // Keep tower interiors clearly readable even at night
      hemiLightRef.current.intensity = sky.hemiIntensity + sky.nightGlow * 0.32 * powerFactor;
    }

    if (fillLightRef.current) {
      // Warm interior dollhouse fill switches on cleanly at night!
      fillLightRef.current.intensity = 0.55 + sky.nightGlow * 0.85 * powerFactor;
      fillLightRef.current.color.set(sky.nightGlow > 0.2 ? "#fde68a" : "#fff7ed");
    }

    if (indoorNightLightRef.current) {
      const focusY = state.cutawayEnabled ? floorToWorldY(state.activeFloor) + 3.2 : 8.5;
      indoorNightLightRef.current.position.set(0, focusY, 4.5);
      indoorNightLightRef.current.intensity = sky.nightGlow * 55 * powerFactor;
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
        shadow-camera-far={150}
        shadow-camera-left={-38}
        shadow-camera-right={38}
        shadow-camera-top={54}
        shadow-camera-bottom={-22}
      />
      <directionalLight
        ref={fillLightRef}
        position={[-16, 28, 26]}
        intensity={0.65}
        color="#fff7ed"
      />
      {/* Warm golden indoor tower lighting that switches on automatically at dusk/night */}
      <pointLight
        ref={indoorNightLightRef}
        position={[0, 6, 4.5]}
        color="#fef08a"
        intensity={0}
        distance={46}
        decay={1.4}
      />
    </>
  );
}

/**
 * Smooth OrbitControls with preset transitions + gentle elevation tracking when slicing floors.
 */
function CameraRig() {
  const { camera, size } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const cameraPresetNonce = useGameStore((s) => s.cameraPresetNonce);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const activeTool = useGameStore((s) => s.activeTool);
  const [shiftHeld, setShiftHeld] = useState(false);

  const isTransitioningRef = useRef(false);
  const desiredPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.iso_right.pos));
  const desiredTargetRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.iso_right.target));
  const desiredFovRef = useRef<number>(CAMERA_PRESETS.iso_right.fov);
  const prevFloorYRef = useRef<number>(floorToWorldY(activeFloor));
  const floorShiftDeltaRef = useRef<number>(0);

  useEffect(() => {
    const updateShift = (event: KeyboardEvent) => setShiftHeld(event.shiftKey);
    const resetShift = () => setShiftHeld(false);
    window.addEventListener("keydown", updateShift);
    window.addEventListener("keyup", updateShift);
    window.addEventListener("blur", resetShift);
    return () => {
      window.removeEventListener("keydown", updateShift);
      window.removeEventListener("keyup", updateShift);
      window.removeEventListener("blur", resetShift);
    };
  }, []);

  // Trigger camera preset transition (reads maxBuiltFloor on demand so building never hijacks camera!)
  useEffect(() => {
    const { rooms, lifts } = useGameStore.getState();
    const minBuiltFloor = Math.min(
      0,
      ...rooms.map((room) => room.floor),
      ...lifts.map((lift) => lift.minFloor),
    );
    const maxBuiltFloor = Math.max(
      1,
      ...rooms.map((room) => room.floor),
      ...lifts.map((lift) => lift.maxFloor),
    );
    const preset = CAMERA_PRESETS[cameraPreset] ?? CAMERA_PRESETS.iso_right;
    const fullHeight = (maxBuiltFloor + 1 - minBuiltFloor) * FLOOR_HEIGHT + 2.4;
    const focusY = cutawayEnabled
      ? floorToWorldY(activeFloor) + 1.2
      : floorToWorldY(minBuiltFloor) + fullHeight / 2;

    const targetFovDeg = preset.fov;
    desiredFovRef.current = targetFovDeg;
    const verticalFov = THREE.MathUtils.degToRad(targetFovDeg);
    const aspect = size.width / Math.max(1, size.height);
    const halfFovV = verticalFov / 2;
    const halfFovH = Math.atan(Math.tan(halfFovV) * aspect);

    if (cameraPreset === "top_2d") {
      // Exact overhead 2D blueprint framing fitting the 10x10 floorplate cleanly
      const distV = (TOWER_DEPTH / 2 + 2.8) / Math.tan(halfFovV);
      const distH = (TOWER_WIDTH / 2 + 2.8) / Math.tan(halfFovH);
      const dist = Math.max(distV, distH);
      desiredPosRef.current.set(0, focusY + dist, 0.01);
      desiredTargetRef.current.set(0, focusY, 0);
    } else if (cameraPreset === "front_2d") {
      // Exact flat 2D front elevation framing the full tower width & height cleanly
      const elevationHeight = cutawayEnabled ? FLOOR_HEIGHT * 3.5 : fullHeight + 2.5;
      const distV = (elevationHeight / 2 + 1.8) / Math.tan(halfFovV);
      const distH = (TOWER_WIDTH / 2 + 3.2) / Math.tan(halfFovH);
      const dist = Math.max(distV, distH);
      desiredPosRef.current.set(0, focusY, dist);
      desiredTargetRef.current.set(0, focusY, 0);
    } else {
      const halfFov = Math.min(halfFovV, halfFovH);
      const radius = Math.hypot(TOWER_WIDTH, TOWER_DEPTH, cutawayEnabled ? FLOOR_HEIGHT : fullHeight) / 2;
      const offset = new THREE.Vector3(...preset.pos).sub(new THREE.Vector3(...preset.target));
      offset.setLength(Math.max(offset.length(), (radius / Math.sin(halfFov)) * 1.04));
      desiredPosRef.current.copy(offset).add(new THREE.Vector3(0, focusY, 0));
      desiredTargetRef.current.set(preset.target[0], focusY, preset.target[2]);
    }

    prevFloorYRef.current = floorToWorldY(activeFloor);
    floorShiftDeltaRef.current = 0;
    isTransitioningRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPreset, cameraPresetNonce, cutawayEnabled, size.width, size.height, camera]);

  // Smoothly shift camera elevation when player steps activeFloor up/down in cutaway mode
  useEffect(() => {
    const nextY = floorToWorldY(activeFloor);
    const deltaY = nextY - prevFloorYRef.current;
    prevFloorYRef.current = nextY;
    if (cutawayEnabled && Math.abs(deltaY) > 0.01) {
      if (isTransitioningRef.current) {
        desiredPosRef.current.y += deltaY;
        desiredTargetRef.current.y += deltaY;
      } else {
        floorShiftDeltaRef.current += deltaY;
      }
    }
  }, [activeFloor, cutawayEnabled]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const step = 1 - Math.exp(-Math.min(delta, 0.1) * 7.5);

    // Smoothly interpolate FOV between 3D (35 deg) and flat 2D views (14 deg)
    if (camera instanceof THREE.PerspectiveCamera) {
      const fovDiff = desiredFovRef.current - camera.fov;
      if (Math.abs(fovDiff) > 0.04) {
        camera.fov += fovDiff * step;
        camera.updateProjectionMatrix();
      } else if (camera.fov !== desiredFovRef.current) {
        camera.fov = desiredFovRef.current;
        camera.updateProjectionMatrix();
      }
    }

    if (isTransitioningRef.current) {
      camera.position.lerp(desiredPosRef.current, step);
      controls.target.lerp(desiredTargetRef.current, step);
      controls.update();

      if (
        camera.position.distanceTo(desiredPosRef.current) < 0.08 &&
        controls.target.distanceTo(desiredTargetRef.current) < 0.08
      ) {
        camera.position.copy(desiredPosRef.current);
        controls.target.copy(desiredTargetRef.current);
        controls.update();
        isTransitioningRef.current = false;
      }
      return;
    }

    if (Math.abs(floorShiftDeltaRef.current) > 0.005) {
      const move = floorShiftDeltaRef.current * step;
      floorShiftDeltaRef.current -= move;
      camera.position.y += move;
      controls.target.y += move;
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      screenSpacePanning
      mouseButtons={{
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      }}
      enableRotate={!(shiftHeld && (activeTool === "corridor" || activeTool === "lobby"))}
      enablePan={!(shiftHeld && (activeTool === "corridor" || activeTool === "lobby"))}
      target={CAMERA_PRESETS.iso_right.target}
      minDistance={12}
      maxDistance={320}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 2}
      onStart={() => {
        isTransitioningRef.current = false;
        floorShiftDeltaRef.current = 0;
      }}
    />
  );
}

/**
 * Crisp 10x10 2D floorplate architectural grid & glowing perimeter frame on activeFloor.
 */
function FloorplateGridGuides() {
  const activeTool = useGameStore((s) => s.activeTool);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);

  const showFullGrid = activeTool !== "select" || cutawayEnabled;
  const isBuildMode = activeTool !== "select";

  const gridGeom = useMemo(() => {
    const halfW = TOWER_WIDTH / 2;
    const halfD = TOWER_DEPTH / 2;
    const verts: number[] = [];

    // Vertical (North-South) lines across columns
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = -halfW + c * TILE_SIZE;
      verts.push(x, 0, -halfD, x, 0, halfD);
    }
    // Horizontal (East-West) lines across rows
    for (let r = 0; r <= GRID_ROWS; r++) {
      const z = -halfD + r * TILE_SIZE;
      verts.push(-halfW, 0, z, halfW, 0, z);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    return geom;
  }, []);

  const borderGeom = useMemo(() => {
    const halfW = TOWER_WIDTH / 2 + 0.08;
    const halfD = TOWER_DEPTH / 2 + 0.08;
    const verts = [
      -halfW, 0, -halfD, halfW, 0, -halfD,
      halfW, 0, -halfD, halfW, 0, halfD,
      halfW, 0, halfD, -halfW, 0, halfD,
      -halfW, 0, halfD, -halfW, 0, -halfD,
    ];
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    return geom;
  }, []);

  useEffect(() => () => { gridGeom.dispose(); borderGeom.dispose(); }, [gridGeom, borderGeom]);

  if (!showFullGrid) return null;

  const y = floorToWorldY(activeFloor) + 0.165;

  return (
    <group position={[0, y, 0]}>
      {/* Subtle translucent floorplate base hint so empty tiles on activeFloor are easy to click */}
      {isBuildMode && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <planeGeometry args={[TOWER_WIDTH, TOWER_DEPTH]} />
          <meshBasicMaterial
            color={activeFloor < 0 ? "#93c5fd" : "#fef9c3"}
            transparent
            opacity={0.14}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* 10x10 tile grid */}
      <lineSegments geometry={gridGeom}>
        <lineBasicMaterial
          color={isBuildMode ? "#0284c7" : "#475569"}
          transparent
          opacity={isBuildMode ? 0.55 : 0.22}
        />
      </lineSegments>

      {/* Active floor rim highlight */}
      <lineSegments geometry={borderGeom} position={[0, 0.02, 0]}>
        <lineBasicMaterial
          color={activeFloor < 0 ? "#38bdf8" : "#f59e0b"}
          transparent
          opacity={0.85}
        />
      </lineSegments>

      {/* Tiny front-entrance arrow marker on Ground floor */}
      {activeFloor === 0 && (
        <mesh position={[0, 0.02, TOWER_DEPTH / 2 + 0.55]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.45, 3]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.75} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Lightweight instanced seasonal particles around the tower exterior:
 * spring = drifting pink blossom petals, winter = gentle falling cartoon snowflakes.
 * One InstancedMesh per season, a single draw call, no per-frame allocations.
 */
const SNOW_COUNT = 140;
const PETAL_COUNT = 48;
const SNOW_GEOM = new THREE.IcosahedronGeometry(0.11, 0);
const PETAL_GEOM = (() => {
  const g = new THREE.CircleGeometry(0.13, 7);
  g.scale(1, 0.55, 1);
  return g;
})();
const SNOW_MAT = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, depthWrite: false });
const PETAL_MAT = new THREE.MeshBasicMaterial({
  color: "#f9a8d4",
  transparent: true,
  opacity: 0.9,
  side: THREE.DoubleSide,
  depthWrite: false,
});

interface FallingFlake {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  sway: number;
  phase: number;
  spin: number;
  scale: number;
}

const _flakeDummy = new THREE.Object3D();

function SeasonalParticleField({ kind, topY }: { kind: "snow" | "petal"; topY: number }) {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const count = kind === "snow" ? SNOW_COUNT : PETAL_COUNT;
  const bottomY = floorToWorldY(MIN_FLOOR) - 1;

  const flakes = useMemo<FallingFlake[]>(
    () =>
      Array.from({ length: count }, () => ({
        angle: Math.random() * Math.PI * 2,
        // Keep the swirl outside the 22x22 floorplate (half-diagonal ~15.6)
        radius: 16.5 + Math.random() * 18,
        y: Math.random(),
        speed: kind === "snow" ? 0.9 + Math.random() * 0.8 : 0.55 + Math.random() * 0.45,
        sway: kind === "snow" ? 0.35 + Math.random() * 0.4 : 0.9 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * (kind === "snow" ? 2 : 5),
        scale: kind === "snow" ? 0.7 + Math.random() * 0.7 : 0.8 + Math.random() * 0.5,
      })),
    [count, kind],
  );

  useFrame(({ clock }, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();
    const span = Math.max(8, topY - bottomY);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y -= (f.speed * dt) / span;
      if (f.y < 0) {
        f.y += 1;
        f.angle = Math.random() * Math.PI * 2;
      }
      // Petals lazily orbit around the tower on the breeze; snow drifts with a soft sway
      f.angle += dt * (kind === "petal" ? 0.08 : 0.015);
      const sway = Math.sin(t * 0.9 + f.phase) * f.sway;
      const x = Math.cos(f.angle) * f.radius + sway;
      const z = Math.sin(f.angle) * f.radius + Math.cos(t * 0.7 + f.phase) * f.sway * 0.6;
      _flakeDummy.position.set(x, bottomY + f.y * span, z);
      _flakeDummy.rotation.set(t * f.spin + f.phase, t * f.spin * 0.6, f.phase);
      _flakeDummy.scale.setScalar(f.scale);
      _flakeDummy.updateMatrix();
      mesh.setMatrixAt(i, _flakeDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[kind === "snow" ? SNOW_GEOM : PETAL_GEOM, kind === "snow" ? SNOW_MAT : PETAL_MAT, count]}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}

function SeasonalParticles() {
  const season = useGameStore((s) => s.metrics.season);
  const roofFloor = useGameStore((s) => {
    let m = 1;
    for (const r of s.rooms) if (r.floor > m) m = r.floor;
    return m;
  });
  const topY = floorToWorldY(roofFloor) + 14;
  if (season === "winter") return <SeasonalParticleField key="snow" kind="snow" topY={topY} />;
  if (season === "spring") return <SeasonalParticleField key="petal" kind="petal" topY={topY} />;
  return null;
}

export function TowerScene() {
  const setSelected = useGameStore((s) => s.setSelected);
  const setTool = useGameStore((s) => s.setTool);
  const setHoveredCell = useGameStore((s) => s.setHoveredCell);
  const activeTool = useGameStore((s) => s.activeTool);
  const rightDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const handleRightPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      rightDownPosRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleRightPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 2) return;
    const start = rightDownPosRef.current;
    rightDownPosRef.current = null;
    if (!start) return;
    // Quick right-click (< 5px drag) cancels active build tool & deselects; right-drag still pans OrbitControls!
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) {
      const store = useGameStore.getState();
      if (store.activeTool !== "select") {
        setTool("select");
      }
      setSelected(null);
      setHoveredCell(null);
    }
  };

  return (
    <div
      className="relative h-full w-full select-none"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleRightPointerDown}
      onPointerUp={handleRightPointerUp}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          position: CAMERA_PRESETS.iso_right.pos,
          fov: 35,
          near: 0.5,
          far: 480,
        }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        onPointerMissed={() => {
          if (activeTool === "select") {
            setSelected(null);
          }
        }}
      >
        <SceneAtmosphere />
        <CameraRig />

        <EnvironmentBackdrop />
        <RoomModels />
        <LiftModels />
        <AgentsRenderer />
        <SceneEffects />
        <SeasonalParticles />
        <FloorplateGridGuides />
        <BuildGhost />
      </Canvas>
    </div>
  );
}

export default TowerScene;
