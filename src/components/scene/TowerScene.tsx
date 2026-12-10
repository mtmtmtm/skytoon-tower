"use client";

import React, { ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  INITIAL_PLOT_BOUNDS,
  MIN_FLOOR,
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
} from "@/game/constants";
import type { CameraPreset, PlotBounds, Season, WeatherType } from "@/game/types";
import { getMainEntranceLobby } from "@/game/simulation";
import { stopDiegeticSoundscape, updateDiegeticSoundscape } from "@/game/audio";
import { useGameStore } from "@/store/useGameStore";
import { getSkyPalette } from "./CartoonMaterials";
import { EnvironmentBackdrop, getSunOrbPosition } from "./EnvironmentBackdrop";
import { RoomModels, getPlotFrame } from "./RoomModels";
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
const RAIN_SKY = new THREE.Color("#7b8ea3");
const RAIN_FOG = new THREE.Color("#9aa9b8");
const HEAT_SUN = new THREE.Color("#ffb347");
const HEAT_SKY = new THREE.Color("#ffd8a8");
const RAIN_ZENITH = new THREE.Color("#5f7085");
const _sunDir = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Procedural Atmospheric Sky Dome — one inverted low-poly sphere, one tiny shader, zero textures.
// ---------------------------------------------------------------------------
const SKY_DOME_RADIUS = 300;
const SKY_DOME_GEOM = new THREE.SphereGeometry(SKY_DOME_RADIUS, 32, 16);

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_Position.z = gl_Position.w; // pin to the far plane so the dome never clips scenery
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 midColor;
  uniform vec3 bottomColor;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  uniform float sunGlow;
  uniform float horizonSharpness;
  varying vec3 vDir;

  // Cheap screen-space dither to kill gradient banding
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    // Above horizon: luminous horizon glow easing into deep zenith
    float up = pow(clamp(h, 0.0, 1.0), horizonSharpness);
    vec3 col = mix(midColor, topColor, smoothstep(0.0, 1.0, up));
    // Below horizon: soft haze settling into the ground tone
    float down = smoothstep(0.0, 0.35, -h);
    col = mix(col, bottomColor, down);
    // Warm atmospheric sun bloom around the sun direction
    float s = max(dot(dir, normalize(sunDir)), 0.0);
    col += sunColor * (pow(s, 48.0) * 0.55 + pow(s, 6.0) * 0.16) * sunGlow;
    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: new THREE.Color("#3b8be0") },
      midColor: { value: new THREE.Color("#cbe8fb") },
      bottomColor: { value: new THREE.Color("#f1f5f6") },
      sunColor: { value: new THREE.Color("#fff6e0") },
      sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5) },
      sunGlow: { value: 1 },
      horizonSharpness: { value: 0.55 },
    },
    vertexShader: SKY_DOME_VERT,
    fragmentShader: SKY_DOME_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
}

function SceneAtmosphere() {
  const { scene, camera } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const indoorNightLightRef = useRef<THREE.PointLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const skyDomeRef = useRef<THREE.Mesh | null>(null);
  const skyMat = useMemo(() => createSkyDomeMaterial(), []);
  useEffect(() => () => skyMat.dispose(), [skyMat]);

  const bgColorRef = useRef(new THREE.Color("#82d4ff"));
  const fogRef = useRef<THREE.Fog | null>(null);
  const soundscapeAccumRef = useRef(0);

  useEffect(() => {
    const fog = new THREE.Fog("#c7e3f6", 360, 780);
    scene.fog = fog;
    scene.background = bgColorRef.current;
    fogRef.current = fog;
    return () => {
      scene.fog = null;
      stopDiegeticSoundscape();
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
    rain: 0,
    heat: 0,
  });

  useFrame((_, delta) => {
    const state = useGameStore.getState();
    const sky = getSkyPalette(state.timeMinutes);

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
    // Smoothly blended weather mood: overcast grey rain vs warm heatwave sunlight
    const weather = state.metrics.weather ?? "sunny";
    g.rain += ((weather === "rainy" ? 1 : 0) - g.rain) * k;
    g.heat += ((weather === "heatwave" ? 1 : 0) - g.heat) * k;
    // Seasonal tint fades back at night so evening/night palettes stay legible
    const dayWeight = 1 - sky.nightGlow * 0.7;

    bgColorRef.current.set(sky.skyColor).lerp(g.sky, g.skyAmt * dayWeight);
    bgColorRef.current.lerp(RAIN_SKY, g.rain * 0.55 * dayWeight).lerp(HEAT_SKY, g.heat * 0.22 * dayWeight);
    scene.background = bgColorRef.current;
    if (fogRef.current) {
      fogRef.current.color
        .set(sky.horizonColor)
        .lerp(_gradeColor.set(sky.fogColor), 0.5)
        .lerp(g.fog, g.fogAmt * dayWeight)
        .lerp(RAIN_FOG, g.rain * 0.5);
      // Keep the entire tower 100% haze-free at any zoom (even Full Building View & 2D Front View on 40F skyscrapers!)
      const camDist = camera.position.length();
      const nearDist = Math.max(360, camDist + 220 - g.rain * 40);
      fogRef.current.near = nearDist;
      fogRef.current.far = nearDist + 420;
    }

    // Gradient sky dome follows the camera so it always fills the view (single draw call)
    const dome = skyDomeRef.current;
    if (dome) {
      dome.position.copy(camera.position);
      const u = skyMat.uniforms;
      (u.topColor.value as THREE.Color)
        .set(sky.zenithColor)
        .lerp(g.sky, g.skyAmt * 0.6 * dayWeight)
        .lerp(RAIN_ZENITH, g.rain * 0.6 * dayWeight);
      (u.midColor.value as THREE.Color)
        .set(sky.horizonColor)
        .lerp(g.fog, g.fogAmt * 0.5 * dayWeight)
        .lerp(RAIN_FOG, g.rain * 0.55 * dayWeight)
        .lerp(HEAT_SKY, g.heat * 0.3 * dayWeight);
      (u.bottomColor.value as THREE.Color)
        .set(sky.groundColor)
        .lerp(RAIN_FOG, g.rain * 0.5 * dayWeight);
      (u.sunColor.value as THREE.Color).set(sky.sunColor).lerp(HEAT_SUN, g.heat * 0.5);
      // Bloom exactly around the visible sun orb (falls back to the key-light direction at night)
      if (getSunOrbPosition(state.timeMinutes, _sunDir)) _sunDir.sub(camera.position).normalize();
      else _sunDir.set(sky.sunPosition[0], sky.sunPosition[1], sky.sunPosition[2]).normalize();
      (u.sunDir.value as THREE.Vector3).copy(_sunDir);
      u.sunGlow.value = (1 - sky.nightGlow * 0.85) * (1 - g.rain * 0.75) * (1 + g.heat * 0.5);
    }

    if (dirLightRef.current) {
      dirLightRef.current.position.set(
        sky.sunPosition[0],
        sky.sunPosition[1],
        sky.sunPosition[2],
      );
      dirLightRef.current.color
        .set(sky.sunColor)
        .lerp(g.sun, g.sunAmt * dayWeight)
        .lerp(HEAT_SUN, g.heat * 0.45 * dayWeight);
      dirLightRef.current.intensity =
        sky.sunIntensity * 1.08 * (1 + (g.sunMul - 1) * dayWeight) * (1 - g.rain * 0.38) * (1 + g.heat * 0.12);
    }

    if (hemiLightRef.current) {
      // Soft cool-blue sky bounce from above, warm travertine bounce from the ground
      hemiLightRef.current.color.set(sky.hemiSkyColor).lerp(g.hemi, g.hemiAmt * dayWeight);
      hemiLightRef.current.groundColor.set(sky.hemiGroundColor);
      // Keep tower interiors clearly readable even at night
      hemiLightRef.current.intensity = sky.hemiIntensity * 1.05 + sky.nightGlow * 0.32;
    }

    if (rimLightRef.current) {
      // Subtle warm rim backlight opposite the sun: crisp silhouettes, golden at dusk
      rimLightRef.current.position.set(-sky.sunPosition[0] * 0.8, 22, -32);
      rimLightRef.current.color.set(sky.nightGlow > 0.5 ? "#8ea2e6" : "#ffd9a8");
      rimLightRef.current.intensity = (0.35 + (1 - Math.abs(sky.nightGlow - 0.45) * 2) * 0.25) * (1 - g.rain * 0.5);
    }

    if (fillLightRef.current) {
      // Warm interior dollhouse fill switches on cleanly at golden hour & night!
      fillLightRef.current.intensity = 0.5 + sky.nightGlow * 0.8;
      fillLightRef.current.color.set(sky.nightGlow > 0.2 ? "#fcd9a0" : "#fff7ed");
    }

    if (indoorNightLightRef.current) {
      const focusY = state.cutawayEnabled ? floorToWorldY(state.activeFloor) + 3.2 : 8.5;
      indoorNightLightRef.current.position.set(0, focusY, 4.5);
      indoorNightLightRef.current.intensity = sky.nightGlow * 58;
    }

    // Throttled 4 Hz camera-responsive diegetic soundscape update
    soundscapeAccumRef.current += Math.min(delta, 0.1);
    if (soundscapeAccumRef.current >= 0.25) {
      soundscapeAccumRef.current = 0;
      const focusFloor = state.cutawayEnabled ? state.activeFloor : 0;
      const footfallMap = state.metrics.floorFootfall ?? {};
      let mallFootfall = footfallMap[focusFloor] ?? 0;
      if (!state.cutawayEnabled) {
        // Full-tower view: blend nearby floors so ground-floor lobby life still drives the bed
        mallFootfall = Math.max(
          mallFootfall,
          footfallMap[0] ?? 0,
          footfallMap[1] ?? 0,
          footfallMap[-1] ?? 0,
        );
      }
      let hasActiveStage = false;
      let hasCafe = false;
      let nearMetro = false;
      let hasOffice = false;
      let hasHotel = false;
      for (let i = 0; i < state.rooms.length; i++) {
        const r = state.rooms[i];
        if (!r.connected) continue;
        const floorDelta = Math.abs(r.floor - focusFloor);
        const nearFocus = state.cutawayEnabled ? floorDelta <= 1 : floorDelta <= 3 || r.floor <= 2;
        if (r.type === "stage" && nearFocus) hasActiveStage = true;
        if ((r.type === "foodcourt" || r.type === "hotel_restaurant" || r.type === "mall") && nearFocus) {
          hasCafe = true;
        }
        if (r.type === "metro" && focusFloor <= 0) nearMetro = true;
        // Offices: nearby commercial desks, or any commercial tower when viewing full exterior
        if (
          r.type === "commercial" ||
          r.type === "conference" ||
          r.type === "security"
        ) {
          if (nearFocus || floorDelta <= 2 || !state.cutawayEnabled) hasOffice = true;
        }
        if (
          (r.type === "hotel" ||
            r.type === "hotel_single" ||
            r.type === "hotel_counter" ||
            r.type === "lobby") &&
          nearFocus
        ) {
          hasHotel = true;
        }
      }
      let walkers = 0;
      let indoors = 0;
      const people = state.people;
      const sample = Math.min(people.length, 220);
      for (let i = 0; i < sample; i++) {
        const p = people[i];
        const df = Math.abs(p.floor - focusFloor);
        if (state.cutawayEnabled ? df > 1.25 : df > 4 && p.floor > 2) continue;
        if (p.state === "walking" || p.state === "using_stairs" || p.state === "waiting_lift") walkers++;
        if (p.state === "inside_room" || p.state === "walking" || p.state === "waiting_lift") indoors++;
      }
      updateDiegeticSoundscape(
        {
          camDist: camera.position.length(),
          focusFloor,
          cutawayEnabled: state.cutawayEnabled,
          weather: state.metrics.weather ?? "sunny",
          hour: (state.timeMinutes % 1440) / 60,
          mallFootfall,
          hasActiveStage,
          nearMetro,
          hasCafe,
          hasOffice,
          hasHotel,
          walkDensity: Math.min(1, walkers / 36),
          indoorCrowd: Math.min(1, indoors / 48),
        },
        state.ambientEnabled && state.speed > 0,
        state.muted,
        state.masterVolume,
      );
    }
  });

  return (
    <>
      <mesh
        ref={skyDomeRef}
        geometry={SKY_DOME_GEOM}
        material={skyMat}
        frustumCulled={false}
        renderOrder={-1000}
        raycast={() => null}
      />
      <hemisphereLight ref={hemiLightRef} args={["#d6eeff", "#cdb594", 1.05]} />
      <directionalLight
        ref={dirLightRef}
        position={[24, 42, 28]}
        intensity={2.0}
        color="#fff6e0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
        shadow-camera-near={5}
        shadow-camera-far={220}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={95}
        shadow-camera-bottom={-24}
      />
      <directionalLight
        ref={fillLightRef}
        position={[-16, 28, 26]}
        intensity={0.6}
        color="#fff7ed"
      />
      <directionalLight ref={rimLightRef} position={[-20, 22, -32]} intensity={0.4} color="#ffd9a8" />
      {/* Warm golden indoor tower lighting that switches on automatically at dusk/night */}
      <pointLight
        ref={indoorNightLightRef}
        position={[0, 6, 4.5]}
        color="#fcd38d"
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
  const plotKey = useGameStore((s) => {
    const b = s.plotBounds ?? INITIAL_PLOT_BOUNDS;
    return `${b.minCol},${b.maxCol},${b.minRow},${b.maxRow}`;
  });

  useEffect(() => {
    const { rooms, lifts, plotBounds } = useGameStore.getState();
    // Frame the whole (expandable) complex plot, not just the 10x10 starter footprint
    const frame = getPlotFrame(plotBounds ?? INITIAL_PLOT_BOUNDS);
    const TOWER_WIDTH = frame.w;
    const TOWER_DEPTH = frame.d;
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
      desiredPosRef.current.set(frame.cx, focusY + dist, frame.cz + 0.01);
      desiredTargetRef.current.set(frame.cx, focusY, frame.cz);
    } else if (cameraPreset === "front_2d") {
      // Exact flat 2D front elevation framing the full tower width & height cleanly
      const elevationHeight = cutawayEnabled ? FLOOR_HEIGHT * 3.5 : fullHeight + 2.5;
      const distV = (elevationHeight / 2 + 1.8) / Math.tan(halfFovV);
      const distH = (TOWER_WIDTH / 2 + 3.2) / Math.tan(halfFovH);
      const dist = Math.max(distV, distH);
      desiredPosRef.current.set(frame.cx, focusY, frame.cz + dist);
      desiredTargetRef.current.set(frame.cx, focusY, frame.cz);
    } else {
      const halfFov = Math.min(halfFovV, halfFovH);
      const radius = Math.hypot(TOWER_WIDTH, TOWER_DEPTH, cutawayEnabled ? FLOOR_HEIGHT : fullHeight) / 2;
      const offset = new THREE.Vector3(...preset.pos).sub(new THREE.Vector3(...preset.target));
      offset.setLength(Math.max(offset.length(), (radius / Math.sin(halfFov)) * 1.04));
      desiredPosRef.current.copy(offset).add(new THREE.Vector3(frame.cx, focusY, frame.cz));
      desiredTargetRef.current.set(preset.target[0] + frame.cx, focusY, preset.target[2] + frame.cz);
    }

    prevFloorYRef.current = floorToWorldY(activeFloor);
    floorShiftDeltaRef.current = 0;
    isTransitioningRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPreset, cameraPresetNonce, cutawayEnabled, size.width, size.height, camera, plotKey]);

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
      touches={{
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      }}
      enableRotate={!(shiftHeld && (activeTool === "corridor" || activeTool === "lobby"))}
      enablePan={!(shiftHeld && (activeTool === "corridor" || activeTool === "lobby"))}
      target={CAMERA_PRESETS.iso_right.target}
      minDistance={12}
      maxDistance={480}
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
 * Crisp luminous architectural blueprint grid on activeFloor: fine tile lines, stronger major
 * lines every 5 tiles, a glowing perimeter rim and pulsing L-shaped corner ticks.
 */
const GRID_TICK_MAT = new THREE.MeshBasicMaterial({
  color: "#fbbf24",
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const GRID_TICK_BASEMENT = new THREE.Color("#38bdf8");
const GRID_TICK_UPPER = new THREE.Color("#fbbf24");

function FloorplateGridGuides() {
  const activeTool = useGameStore((s) => s.activeTool);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);

  const plotBounds = useGameStore((s) => s.plotBounds) ?? INITIAL_PLOT_BOUNDS;
  // Primitive selector: only re-renders when the main entrance column actually moves
  const entranceCol = useGameStore((s) => getMainEntranceLobby(s.rooms)?.col ?? 4);
  const { minCol, maxCol, minRow, maxRow } = plotBounds;
  const frame = useMemo(
    () => getPlotFrame({ minCol, maxCol, minRow, maxRow }),
    [minCol, maxCol, minRow, maxRow],
  );
  const TOWER_WIDTH = frame.w;
  const TOWER_DEPTH = frame.d;
  const cols = maxCol - minCol + 1;
  const rows = maxRow - minRow + 1;

  const showFullGrid = activeTool !== "select" || cutawayEnabled;
  const isBuildMode = activeTool !== "select";
  const rimMatRef = useRef<THREE.LineBasicMaterial | null>(null);

  const { gridGeom, majorGeom } = useMemo(() => {
    const halfW = frame.w / 2;
    const halfD = frame.d / 2;
    const minor: number[] = [];
    const major: number[] = [];

    // Vertical (North-South) lines across columns
    for (let c = 0; c <= cols; c++) {
      const x = -halfW + c * TILE_SIZE;
      ((minCol + c) % 5 === 0 ? major : minor).push(x, 0, -halfD, x, 0, halfD);
    }
    // Horizontal (East-West) lines across rows
    for (let r = 0; r <= rows; r++) {
      const z = -halfD + r * TILE_SIZE;
      ((minRow + r) % 5 === 0 ? major : minor).push(-halfW, 0, z, halfW, 0, z);
    }

    const g1 = new THREE.BufferGeometry();
    g1.setAttribute("position", new THREE.Float32BufferAttribute(minor, 3));
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute("position", new THREE.Float32BufferAttribute(major, 3));
    return { gridGeom: g1, majorGeom: g2 };
  }, [frame, cols, rows, minCol, minRow]);

  const borderGeom = useMemo(() => {
    const halfW = frame.w / 2 + 0.08;
    const halfD = frame.d / 2 + 0.08;
    const verts = [
      -halfW, 0, -halfD, halfW, 0, -halfD,
      halfW, 0, -halfD, halfW, 0, halfD,
      halfW, 0, halfD, -halfW, 0, halfD,
      -halfW, 0, halfD, -halfW, 0, -halfD,
    ];
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    return geom;
  }, [frame]);

  useEffect(
    () => () => {
      gridGeom.dispose();
      majorGeom.dispose();
      borderGeom.dispose();
    },
    [gridGeom, majorGeom, borderGeom],
  );

  useFrame(({ clock }) => {
    if (!showFullGrid) return;
    const pulse = 0.72 + Math.sin(clock.getElapsedTime() * 2.4) * 0.22;
    GRID_TICK_MAT.opacity = pulse;
    GRID_TICK_MAT.color.copy(activeFloor < 0 ? GRID_TICK_BASEMENT : GRID_TICK_UPPER);
    if (rimMatRef.current) rimMatRef.current.opacity = 0.65 + pulse * 0.3;
  });

  if (!showFullGrid) return null;

  const y = floorToWorldY(activeFloor) + 0.165;
  const tickLen = Math.min(1.6, TILE_SIZE * 0.8);
  const tickT = 0.07;
  const hx = TOWER_WIDTH / 2 + 0.16;
  const hz = TOWER_DEPTH / 2 + 0.16;
  const corners: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  return (
    <group position={[frame.cx, y, frame.cz]}>
      {/* Subtle translucent blueprint wash so empty tiles on activeFloor are easy to click */}
      {isBuildMode && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} raycast={() => null}>
          <planeGeometry args={[TOWER_WIDTH, TOWER_DEPTH]} />
          <meshBasicMaterial
            color={activeFloor < 0 ? "#1e3a5f" : "#e0f2fe"}
            transparent
            opacity={activeFloor < 0 ? 0.2 : 0.16}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Fine tile grid */}
      <lineSegments geometry={gridGeom}>
        <lineBasicMaterial
          color={isBuildMode ? "#38bdf8" : "#64748b"}
          transparent
          opacity={isBuildMode ? 0.42 : 0.18}
          depthWrite={false}
        />
      </lineSegments>
      {/* Major blueprint lines every 5 tiles */}
      <lineSegments geometry={majorGeom} position={[0, 0.004, 0]}>
        <lineBasicMaterial
          color={isBuildMode ? "#7dd3fc" : "#94a3b8"}
          transparent
          opacity={isBuildMode ? 0.8 : 0.32}
          depthWrite={false}
        />
      </lineSegments>

      {/* Active floor luminous rim */}
      <lineSegments geometry={borderGeom} position={[0, 0.02, 0]}>
        <lineBasicMaterial
          ref={rimMatRef}
          color={activeFloor < 0 ? "#38bdf8" : "#fbbf24"}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </lineSegments>

      {/* Glowing L-shaped corner ticks */}
      {corners.map(([sx, sz]) => (
        <group key={`tick-${sx}-${sz}`} position={[sx * hx, 0.03, sz * hz]}>
          <mesh
            geometry={UNIT_TICK_GEOM}
            material={GRID_TICK_MAT}
            position={[-sx * (tickLen / 2 - tickT / 2), 0, 0]}
            scale={[tickLen, 0.02, tickT]}
            raycast={() => null}
          />
          <mesh
            geometry={UNIT_TICK_GEOM}
            material={GRID_TICK_MAT}
            position={[0, 0, -sz * (tickLen / 2 - tickT / 2)]}
            scale={[tickT, 0.02, tickLen]}
            raycast={() => null}
          />
        </group>
      ))}

      {/* Front-entrance chevron marker on Ground floor */}
      {activeFloor === 0 && (
        <mesh
          position={[colToWorldX(entranceCol) - frame.cx, 0.02, TOWER_DEPTH / 2 + 0.55]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={GRID_TICK_MAT}
          raycast={() => null}
        >
          <circleGeometry args={[0.45, 3]} />
        </mesh>
      )}
    </group>
  );
}
const UNIT_TICK_GEOM = new THREE.BoxGeometry(1, 1, 1);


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

/**
 * Lightweight weather layer: one InstancedMesh of falling rain streaks while `metrics.weather`
 * is "rainy" (single draw call, no per-frame allocations) and a soft pulsing warm sun halo
 * during a "heatwave".
 */
const RAIN_COUNT = 260;
const RAIN_GEOM = new THREE.BoxGeometry(0.03, 0.9, 0.03);
const RAIN_MAT = new THREE.MeshBasicMaterial({ color: "#cfe8ff", transparent: true, opacity: 0.55, depthWrite: false });
const HALO_GEOM = new THREE.SphereGeometry(1, 20, 14);
const HALO_INNER_MAT = new THREE.MeshBasicMaterial({
  color: "#ffd166",
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  fog: false,
});
const HALO_OUTER_MAT = new THREE.MeshBasicMaterial({
  color: "#ff9f43",
  transparent: true,
  opacity: 0.14,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  fog: false,
});
const _rainDummy = new THREE.Object3D();

function RainField({ plot, topY }: { plot: PlotBounds; topY: number }) {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const frame = getPlotFrame(plot);
  const halfX = frame.w / 2 + 14;
  const halfZ = frame.d / 2 + 12;
  const drops = useMemo(
    () =>
      Array.from({ length: RAIN_COUNT }, () => ({
        x: (Math.random() * 2 - 1) * halfX,
        z: (Math.random() * 2 - 1) * halfZ,
        y: Math.random(),
        speed: 0.9 + Math.random() * 0.5,
      })),
    [halfX, halfZ],
  );
  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(delta, 0.1);
    const bottom = -0.2;
    const span = Math.max(10, topY - bottom);
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.y -= (d.speed * 26 * dt) / span;
      if (d.y < 0) d.y += 1;
      _rainDummy.position.set(frame.cx + d.x + d.y * 1.2, bottom + d.y * span, frame.cz + d.z);
      _rainDummy.rotation.set(0, 0, 0.08);
      _rainDummy.updateMatrix();
      mesh.setMatrixAt(i, _rainDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={meshRef} args={[RAIN_GEOM, RAIN_MAT, RAIN_COUNT]} frustumCulled={false} renderOrder={3} />;
}

function HeatwaveSunGlow() {
  const groupRef = useRef<THREE.Group | null>(null);
  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    const sky = getSkyPalette(useGameStore.getState().timeMinutes);
    const day = 1 - sky.nightGlow;
    g.visible = day > 0.15;
    const [sx, sy, sz] = sky.sunPosition;
    const len = Math.max(1, Math.hypot(sx, sy, sz));
    g.position.set((sx / len) * 70, Math.max(18, (sy / len) * 70), (sz / len) * 70 - 20);
    const pulse = 1 + Math.sin(clock.getElapsedTime() * 1.6) * 0.06;
    g.scale.setScalar(pulse);
    HALO_INNER_MAT.opacity = 0.32 * day;
    HALO_OUTER_MAT.opacity = 0.14 * day;
  });
  return (
    <group ref={groupRef}>
      <mesh geometry={HALO_GEOM} material={HALO_INNER_MAT} scale={6} />
      <mesh geometry={HALO_GEOM} material={HALO_OUTER_MAT} scale={12} />
    </group>
  );
}

function WeatherEffects() {
  const weather = useGameStore((s) => s.metrics.weather) as WeatherType | undefined;
  const plot = useGameStore((s) => s.plotBounds) ?? INITIAL_PLOT_BOUNDS;
  const roofFloor = useGameStore((s) => {
    let m = 1;
    for (const r of s.rooms) if (r.floor > m) m = r.floor;
    return m;
  });
  if (weather === "rainy") return <RainField plot={plot} topY={floorToWorldY(roofFloor) + 16} />;
  if (weather === "heatwave") return <HeatwaveSunGlow />;
  return null;
}

/**
 * On-demand WebGL frame capture bridge so live rendering avoids the expensive
 * `preserveDrawingBuffer: true` GPU copy while Share Postcards still capture instantaneously.
 */
function CanvasCaptureBridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const win = window as unknown as {
      __skytoonCaptureFrame?: () => string | null;
    };
    win.__skytoonCaptureFrame = () => {
      try {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/jpeg", 0.92);
      } catch {
        return null;
      }
    };
    return () => {
      delete win.__skytoonCaptureFrame;
    };
  }, [gl, scene, camera]);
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

  const isCompactMobile = typeof window !== "undefined" && window.innerWidth < 768;

  return (
    <div
      className="relative h-full w-full select-none touch-canvas"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleRightPointerDown}
      onPointerUp={handleRightPointerUp}
    >
      <Canvas
        shadows={isCompactMobile ? false : "basic"}
        dpr={isCompactMobile ? [1, 1.25] : [1, 1.5]}
        camera={{
          position: CAMERA_PRESETS.iso_right.pos,
          fov: 35,
          near: 0.5,
          far: 1200,
        }}
        gl={{
          antialias: !isCompactMobile,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        onPointerMissed={() => {
          if (activeTool === "select") {
            setSelected(null);
          }
        }}
      >
        <CanvasCaptureBridge />
        <SceneAtmosphere />
        <CameraRig />

        <EnvironmentBackdrop />
        <RoomModels />
        <LiftModels />
        <AgentsRenderer />
        <SceneEffects />
        <SeasonalParticles />
        <WeatherEffects />
        <FloorplateGridGuides />
        <BuildGhost />
      </Canvas>
    </div>
  );
}

export default TowerScene;
