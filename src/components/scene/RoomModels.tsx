"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import * as THREE from "three";
import {
  B1_CAR_IN_ROW,
  B1_CAR_OUT_ROW,
  FLOOR_HEIGHT,
  INITIAL_PLOT_BOUNDS,
  ROOM_DEFS,
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
  formatFloorLabel,
  rowToWorldZ,
} from "@/game/constants";
import type {
  CardinalDir,
  LiftShaft,
  OverlayMode,
  PlotBounds,
  RentTier,
  RoomInstance,
  RoomType,
  Season,
  WeatherType,
} from "@/game/types";
import { getLiftDoorCell, getMetroConcourseDoor, getRoomDoor, getStairUpperLanding } from "@/game/pathfinding";
import { getMainEntranceLobby } from "@/game/simulation";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  COMMERCIAL_VARIANTS,
  INK_OUTLINE_COLOR,
  MALL_VARIANTS,
  RESIDENTIAL_VARIANTS,
  dirToRotationY,
  getBadgeTexture,
  getCommercialWorkstations,
  getOverlayColor,
  getSkyPalette,
  getSpeechBubbleTexture,
  getTexturedSurfaceMaterial,
  getToonMaterial,
  type ArchitecturalTextureKind,
} from "./CartoonMaterials";
import { LIVING_PROPS_A_TYPES, RoomLivingPropsA } from "./RoomLivingPropsA";
import { LIVING_PROPS_B_TYPES, RoomLivingPropsB } from "./RoomLivingPropsB";
import { MuseumInterior3D, RoomUpgradeBadge3D } from "./MuseumShowcase3D";
import { BreakdownAlert3D, FloorLitterOverlay3D, GardenSceneryAura3D } from "./RctOperationalFx3D";

// 4-bit cardinal neighbor mask flags for corridor & lobby auto-tiling
const MASK_N = 1; // row - 1 (-Z)
const MASK_E = 2; // col + 1 (+X)
const MASK_S = 4; // row + 1 (+Z)
const MASK_W = 8; // col - 1 (-X)

// Shared geometries for animated SimTower overlays & props (prevents per-room GPU allocations)
const FLAME_OUTER_GEOM = new THREE.ConeGeometry(0.28, 0.92, 6);
const FLAME_INNER_GEOM = new THREE.OctahedronGeometry(0.2, 0);
const SMOKE_PUFF_GEOM = new THREE.DodecahedronGeometry(0.24, 0);
const PEST_BUG_GEOM = new THREE.SphereGeometry(0.055, 6, 6);
const FIRE_SPOTS: ReadonlyArray<[number, number, number]> = [
  [-0.22, -0.14, 0.0],
  [0.2, -0.08, 1.7],
  [-0.04, 0.14, 3.1],
  [0.14, 0.16, 4.6],
];
const PEST_ORBITS: ReadonlyArray<{ r: number; speed: number; phase: number; baseY: number }> = [
  { r: 0.52, speed: 5.2, phase: 0.0, baseY: 0.85 },
  { r: 0.68, speed: -6.1, phase: 1.4, baseY: 1.05 },
  { r: 0.44, speed: 7.0, phase: 2.8, baseY: 0.95 },
  { r: 0.62, speed: -5.5, phase: 4.1, baseY: 1.15 },
  { r: 0.36, speed: 6.4, phase: 5.2, baseY: 0.78 },
];

interface RoomMeshProps {
  room: RoomInstance;
  isSelected: boolean;
  isActiveSlice: boolean;
  cutawayEnabled: boolean;
  overlayColor: string | null;
  /** Evaluation View: stronger, outlined SimTower blue/yellow/red heatmap glow */
  overlayStrong?: boolean;
  /** Floor-planning attractiveness label (e.g. "+18%") floated above the room in Zones view */
  overlayLabel?: string | null;
  /** Radiant gold rim for top-tier attractive rooms in Zones view */
  overlayRadiant?: boolean;
  /** car_ramp only: true when the ramp climbs toward local +X/+Z (upper end) */
  rampFlip?: boolean;
  /** hotel / hotel_single only: true during nighttime sleep hours (21:30–07:00) so lights & TV turn off */
  isSleeping?: boolean;
  /** Offices before their staggered wind-down / overtime: keep lamps on even with 0 occupants */
  forceLit?: boolean;
  /** Night-owl hotel TV glow / office overtime warm glow */
  lightMode?: RoomLightMode;
  /** Exterior window dressing: closing hotel curtains / heatwave office blinds */
  windowDressing?: "curtains" | "blinds" | null;
  /** Room life stage: day-1 move-in crates / thriving accents */
  lifeStage?: "movein" | "thriving" | null;
  /** Corridor / lobby high-footfall scuffed floor wear */
  worn?: boolean;
  season?: Season;
  nightGlow: number;
  doorOffset: number;
  neighborMask: number;
  wallMask: number;
  exteriorMask: number;
  onSelect: (id: string) => void;
  onDemolish: (floor: number, col: number, row: number) => void;
}

// ---------------------------------------------------------------------------
// Classic SimTower "FOR LEASE" vacancy + rent-tier accents & Evaluation View
// ---------------------------------------------------------------------------

/** SimTower Evaluation View palette (Blue = happy, Yellow = neutral, Red = unhappy, Slate = vacant). */
const EVAL_BLUE = "#38bdf8";
const EVAL_YELLOW = "#facc15";
const EVAL_RED = "#ef4444";
const EVAL_VACANT = "#475569";

function getEvaluationColor(room: RoomInstance): string | null {
  // Walkable infrastructure (corridors / lobbies / stairs / escalators) is not "evaluated" in classic SimTower
  if (ROOM_DEFS[room.type].walkable || room.type === "stairs" || room.type === "escalator") return null;
  if (room.vacant) return EVAL_VACANT;
  if (room.satisfaction >= 75) return EVAL_BLUE;
  if (room.satisfaction >= 45) return EVAL_YELLOW;
  return EVAL_RED;
}

// Shared unit geometries scaled per-mesh (zero per-room GPU allocations)
const UNIT_BOX_GEOM = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE_GEOM = new THREE.PlaneGeometry(1, 1);
const SHUTTER_SLAT_COUNT = 5;

const SHUTTER_FRAME_MAT = getToonMaterial("#334155");
const SHUTTER_SLAT_MAT = getToonMaterial("#94a3b8");
const GOLD_TRIM_MAT = new THREE.MeshStandardMaterial({
  color: "#facc15",
  emissive: "#f59e0b",
  emissiveIntensity: 0.65,
  metalness: 0.35,
  roughness: 0.35,
});
const EMERALD_TRIM_MAT = new THREE.MeshStandardMaterial({
  color: "#34d399",
  emissive: "#059669",
  emissiveIntensity: 0.55,
  roughness: 0.45,
});
const VACANT_DIM_MAT = new THREE.MeshBasicMaterial({
  color: "#1e293b",
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
/** Lights-off shadow wash for leased rooms that currently have nobody inside. */
const UNUSED_DARK_MAT = new THREE.MeshBasicMaterial({
  color: "#020617",
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});
// Module-level materials are shared by every room: the lights-off pass must never mutate them.
for (const m of [GOLD_TRIM_MAT, EMERALD_TRIM_MAT, VACANT_DIM_MAT, UNUSED_DARK_MAT]) m.userData.shared = true;

// ---------------------------------------------------------------------------
// Lights-off (vacant / unused) rooms, shading helpers & shared primitives
// ---------------------------------------------------------------------------

/** Enclosed tenant / guest rooms whose lamps, screens & signs switch OFF when empty or unleased. */
const DARKENABLE_TYPES: ReadonlySet<RoomType> = new Set<RoomType>([
  "commercial",
  "mall",
  "foodcourt",
  "hotel",
  "hotel_single",
  "residential",
  "cinema",
  "ski",
  "arcade",
  "sport_center",
  "kid_center",
  "gym",
  "pool",
  "conference",
  "hotel_restaurant",
  "medical",
  "museum",
]);

const VACANT_SHADE = 0.42;
const UNUSED_SHADE = 0.56;
const shadeCache = new Map<string, string>();

/** Multiplies a `#rrggbb` colour's sRGB brightness by `f` (cached, so toon materials stay shared). */
function shadeHex(hex: string, f: number): string {
  if (f >= 0.999 || hex.length !== 7 || hex[0] !== "#") return hex;
  const key = `${hex}|${f}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v * f).toString(16).padStart(2, "0");
  const out = `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
  shadeCache.set(key, out);
  return out;
}

/** Shared, cached glowing material (quantised intensity) for procedural lamps, signs & screens. */
const glowMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getGlowMat(color: string, emissive: string, intensity: number): THREE.MeshStandardMaterial {
  const q = Math.round(intensity * 10) / 10;
  const key = `${color}|${emissive}|${q}`;
  let mat = glowMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: q, roughness: 0.4 });
    mat.userData.shared = true;
    glowMatCache.set(key, mat);
  }
  return mat;
}

/**
 * Switches every per-room emissive material in `ref` OFF while `off` is true and restores it after.
 * Re-runs only when the lit state or the interior layout (`layoutKey`) changes, so the per-tick
 * room updates never trigger a scene traversal.
 */
function useLightsOff(ref: React.RefObject<THREE.Object3D | null>, off: boolean, layoutKey: string) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const raw of mats) {
        const m = raw as THREE.MeshStandardMaterial;
        if (!m || m.userData.shared || !m.emissive) continue;
        if (m.emissive.r + m.emissive.g + m.emissive.b === 0) continue;
        if (off) {
          if (m.emissiveIntensity !== 0) {
            m.userData.litEI = m.emissiveIntensity;
            m.emissiveIntensity = 0;
          }
        } else if (m.userData.litEI !== undefined) {
          if (m.emissiveIntensity === 0) m.emissiveIntensity = m.userData.litEI as number;
          delete m.userData.litEI;
        }
      }
    });
  }, [ref, off, layoutKey]);
}

const UNIT_CYL_GEOM = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const UNIT_SPHERE_GEOM = new THREE.SphereGeometry(0.5, 12, 10);
const UNIT_CONE_GEOM = new THREE.ConeGeometry(0.5, 1, 10);
const UNIT_TRI_GEOM = new THREE.ConeGeometry(0.5, 1, 3);
const UNIT_HALF_TORUS_GEOM = new THREE.TorusGeometry(0.5, 0.16, 6, 14, Math.PI);
const UNIT_DOME_GEOM = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
/** Right-angle wedge spanning [-0.5, 0.5]^3, high edge at -X (used for ski slopes & car ramps). */
const UNIT_WEDGE_GEOM = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.5);
  s.lineTo(0.5, -0.5);
  s.lineTo(-0.5, 0.5);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
})();

type V3 = [number, number, number];

// ---------------------------------------------------------------------------
// Sunlit architectural diorama finishes: shared materials & instanced helpers
// ---------------------------------------------------------------------------

/** Tactile floor micro-texture per room type (null = smooth satin toon finish). */
const SLAB_TEXTURE: Partial<Record<RoomType, ArchitecturalTextureKind>> = {
  corridor: "terrazzo",
  lobby: "travertine",
  door: "travertine",
  hotel_counter: "travertine",
  cathedral: "travertine",
  museum: "travertine",
  road: "asphalt",
  car_ramp: "concrete",
  carpark: "concrete",
  helipad: "concrete",
  metro: "terrazzo",
  garden: "grass",
  residential: "wood",
  hotel_restaurant: "wood",
  sport_center: "wood",
  hotel: "carpet",
  hotel_single: "carpet",
  conference: "carpet",
  cinema: "carpet",
  commercial: "carpet",
  arcade: "carpet",
  kid_center: "carpet",
  mall: "terrazzo",
  foodcourt: "terrazzo",
  medical: "terrazzo",
  toilet: "terrazzo",
  pool: "terrazzo",
  gym: "concrete",
  security: "concrete",
  housekeeping: "concrete",
  stage: "terrazzo",
};

function getSlabMaterial(type: RoomType, color: string): THREE.Material {
  const kind = SLAB_TEXTURE[type];
  return kind ? getTexturedSurfaceMaterial(color, kind) : getToonMaterial(color);
}

/** Frosted low-iron glass for hallway balustrades, door transoms & facade doors. */
const BALUSTRADE_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: "#d7eef8",
  transparent: true,
  opacity: 0.3,
  roughness: 0.06,
  metalness: 0.25,
  depthWrite: false,
});
const TRANSOM_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: "#cfe8f5",
  emissive: "#fef3c7",
  emissiveIntensity: 0.12,
  transparent: true,
  opacity: 0.5,
  roughness: 0.18,
  metalness: 0.1,
  depthWrite: false,
});
const ENTRANCE_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: "#bfe3f5",
  emissive: "#7dd3fc",
  emissiveIntensity: 0.18,
  transparent: true,
  opacity: 0.42,
  roughness: 0.05,
  metalness: 0.3,
  depthWrite: false,
});
/** Near-opaque frosted lobby doors for full-tower exterior (ground floor must not read hollow). */
const ENTRANCE_OPAQUE_MAT = new THREE.MeshStandardMaterial({
  color: "#d7eef8",
  emissive: "#93c5fd",
  emissiveIntensity: 0.08,
  transparent: true,
  opacity: 0.92,
  roughness: 0.28,
  metalness: 0.18,
  depthWrite: true,
});
/** Brushed titanium & champagne metal finishes (satin, low metalness so they read without an env map). */
const TITANIUM_MAT = new THREE.MeshStandardMaterial({ color: "#4b5565", metalness: 0.32, roughness: 0.38 });
const CHAMPAGNE_MAT = new THREE.MeshStandardMaterial({ color: "#d8c49c", metalness: 0.38, roughness: 0.32 });
for (const m of [
  BALUSTRADE_GLASS_MAT,
  TRANSOM_GLASS_MAT,
  ENTRANCE_GLASS_MAT,
  ENTRANCE_OPAQUE_MAT,
  TITANIUM_MAT,
  CHAMPAGNE_MAT,
])
  m.userData.shared = true;

const WALL_CAP_COLOR = "#e8dcc0";

/**
 * Slim glass-and-slate balustrade wall for corridor / lobby edges bordering open space:
 * stone plinth, frameless glass panel and a champagne handrail (3 draw calls, no outlines).
 * Pass `solid` for opaque podium walls (full-tower ground floor must not read as glass).
 */
function HallBalustrade({
  len,
  alongX,
  h,
  lobby,
  solid = false,
}: {
  len: number;
  alongX: boolean;
  h: number;
  lobby: boolean;
  solid?: boolean;
}) {
  const plinthH = solid ? Math.min(0.5, h * 0.22) : Math.min(0.38, h * 0.3);
  const panelH = Math.max(0.05, h - plinthH - (solid ? 0.08 : 0.06));
  const t = solid ? 0.18 : 0.13;
  const sx = (a: number, b: number): V3 => (alongX ? [a, 0, b] : [b, 0, a]);
  const sc = (along: number, height: number, thick: number): V3 => (alongX ? [along, height, thick] : [thick, height, along]);
  const plinthMat = lobby
    ? getTexturedSurfaceMaterial(CARTOON_PALETTE.travertineDeep, "travertine")
    : getTexturedSurfaceMaterial("#3d4756", "concrete");
  const panelMat = solid
    ? lobby
      ? getTexturedSurfaceMaterial(CARTOON_PALETTE.travertine, "travertine")
      : getTexturedSurfaceMaterial("#4b5563", "concrete")
    : BALUSTRADE_GLASS_MAT;
  return (
    <group>
      <mesh
        geometry={UNIT_BOX_GEOM}
        material={plinthMat}
        position={[sx(0, 0)[0], plinthH / 2, sx(0, 0)[2]]}
        scale={sc(len, plinthH, t)}
        receiveShadow
        castShadow={solid}
      />
      <mesh
        geometry={UNIT_BOX_GEOM}
        material={panelMat}
        position={[0, plinthH + panelH / 2, 0]}
        scale={sc(len - (solid ? 0.02 : 0.04), panelH, solid ? t * 0.85 : 0.035)}
        receiveShadow={solid}
        castShadow={solid}
      />
      <mesh
        geometry={UNIT_BOX_GEOM}
        material={CHAMPAGNE_MAT}
        position={[0, plinthH + panelH + 0.03, 0]}
        scale={sc(len, solid ? 0.08 : 0.06, solid ? 0.12 : 0.08)}
      />
    </group>
  );
}

const _ibDummy = new THREE.Object3D();
type BoxSpec = [number, number, number, number, number, number]; // x, y, z, sx, sy, sz

/** Many unit boxes in ONE InstancedMesh (facade mullions, spandrels, reveals: single draw call each). */
function InstancedBoxes({ boxes, material, receiveShadow = false }: { boxes: BoxSpec[]; material: THREE.Material; receiveShadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh | null>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      _ibDummy.position.set(b[0], b[1], b[2]);
      _ibDummy.scale.set(b[3], b[4], b[5]);
      _ibDummy.updateMatrix();
      mesh.setMatrixAt(i, _ibDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [boxes]);
  if (!boxes.length) return null;
  return (
    <instancedMesh
      key={boxes.length}
      ref={ref}
      args={[UNIT_BOX_GEOM, material, boxes.length]}
      receiveShadow={receiveShadow}
      raycast={() => null}
    />
  );
}


const ESCALATOR_STEP_COUNT = 11;
const _escDummy = new THREE.Object3D();

/**
 * Animated 3D Twin-Lane Shopping Mall Escalator (2×1, spans floor -> floor + 1).
 * Features continuously gliding metallic UP & DOWN steps in one instanced mesh,
 * clear glass balustrades, black rubber handrails, glowing cyan/gold skirt LEDs,
 * and yellow safety comb plates at both landings!
 */
const MallEscalator3D = React.memo(function MallEscalator3D({
  rotY,
  nightGlow,
}: {
  rotY: number;
  nightGlow: number;
}) {
  const stepsRef = useRef<THREE.InstancedMesh | null>(null);
  const totalSteps = ESCALATOR_STEP_COUNT * 2;
  const runLen = TILE_SIZE * 1.54; // 4.62m inclined span
  const riseH = FLOOR_HEIGHT; // 3.2m floor-to-floor rise
  const slopeLen = Math.hypot(runLen, riseH);
  const slopeAngle = Math.atan2(riseH, runLen);

  const steelMat = useMemo(() => getToonMaterial("#94a3b8"), []);
  const darkRailMat = useMemo(() => getToonMaterial("#0f172a"), []);
  const trussMat = useMemo(() => getToonMaterial("#475569"), []);
  const stepMat = useMemo(() => getToonMaterial("#cbd5e1"), []);
  const safetyYellowMat = useMemo(() => getToonMaterial("#facc15"), []);
  const ledMat = useMemo(
    () => getGlowMat("#e0f2fe", "#38bdf8", 0.95 + nightGlow * 0.9),
    [nightGlow],
  );

  useFrame(({ clock }) => {
    const mesh = stepsRef.current;
    if (!mesh) return;
    const speed = useGameStore.getState().speed;
    const phase = speed > 0 ? (clock.getElapsedTime() * 0.55) % 1 : 0;
    let idx = 0;
    for (let lane = 0; lane < 2; lane++) {
      const z = lane === 0 ? -0.56 : 0.56;
      const dir = lane === 0 ? 1 : -1; // Lane 0 = UP (+X), Lane 1 = DOWN (-X)
      for (let i = 0; i < ESCALATOR_STEP_COUNT; i++) {
        const raw = (i / ESCALATOR_STEP_COUNT + dir * phase + 2) % 1;
        const x = -runLen * 0.5 + raw * runLen;
        const y = 0.14 + raw * (riseH - 0.08);
        _escDummy.position.set(x, y, z);
        _escDummy.rotation.set(0, 0, 0);
        _escDummy.scale.set(0.42, 0.12, 0.92);
        _escDummy.updateMatrix();
        mesh.setMatrixAt(idx++, _escDummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group rotation={[0, rotY, 0]}>
      {/* Lower & Upper brushed-steel landing comb plates + yellow safety edge stripes */}
      <mesh position={[-TILE_SIZE * 0.84, 0.08, 0]} receiveShadow material={steelMat}>
        <boxGeometry args={[TILE_SIZE * 0.34, 0.12, TILE_SIZE * 0.88]} />
      </mesh>
      <mesh position={[-TILE_SIZE * 0.69, 0.145, 0]} material={safetyYellowMat}>
        <boxGeometry args={[0.12, 0.02, TILE_SIZE * 0.84]} />
      </mesh>
      <mesh position={[TILE_SIZE * 0.84, riseH + 0.06, 0]} receiveShadow material={steelMat}>
        <boxGeometry args={[TILE_SIZE * 0.34, 0.12, TILE_SIZE * 0.88]} />
      </mesh>
      <mesh position={[TILE_SIZE * 0.69, riseH + 0.125, 0]} material={safetyYellowMat}>
        <boxGeometry args={[0.12, 0.02, TILE_SIZE * 0.84]} />
      </mesh>

      {/* Structural steel under-truss beams (twin tracks) */}
      {[-0.56, 0.56].map((lz, i) => (
        <mesh
          key={`truss-${i}`}
          position={[0, riseH * 0.5 - 0.12, lz]}
          rotation={[0, 0, slopeAngle]}
          castShadow
          material={trussMat}
        >
          <boxGeometry args={[slopeLen + 0.25, 0.32, 0.96]} />
        </mesh>
      ))}

      {/* Continuously gliding metallic steps (22 steps in 1 InstancedMesh draw call!) */}
      <instancedMesh
        ref={stepsRef}
        args={[UNIT_BOX_GEOM, stepMat, totalSteps]}
        castShadow
        receiveShadow
        raycast={() => null}
      />

      {/* 3 sleek transparent glass balustrades, black moving handrails & glowing cyan skirt LEDs */}
      {[-1.12, 0, 1.12].map((bz, idx) => (
        <group key={`bal-${idx}`} position={[0, 0, bz]}>
          {/* Inclined clear glass balustrade */}
          <mesh
            position={[0, riseH * 0.5 + 0.52, 0]}
            rotation={[0, 0, slopeAngle]}
            material={BALUSTRADE_GLASS_MAT}
          >
            <boxGeometry args={[slopeLen + 0.1, 0.82, 0.05]} />
          </mesh>
          {/* Black moving rubber handrail */}
          <mesh
            position={[0, riseH * 0.5 + 0.94, 0]}
            rotation={[0, 0, slopeAngle]}
            material={darkRailMat}
          >
            <boxGeometry args={[slopeLen + 0.24, 0.09, 0.1]} />
          </mesh>
          {/* Glowing mall LED accent strip along the skirt */}
          <mesh
            position={[0, riseH * 0.5 + 0.14, 0]}
            rotation={[0, 0, slopeAngle]}
            material={ledMat}
          >
            <boxGeometry args={[slopeLen + 0.05, 0.05, 0.08]} />
          </mesh>
          {/* Lower & Upper curved handrail newel caps */}
          <mesh position={[-TILE_SIZE * 0.85, 0.55, 0]} material={darkRailMat}>
            <boxGeometry args={[0.36, 0.88, 0.1]} />
          </mesh>
          <mesh position={[TILE_SIZE * 0.85, riseH + 0.52, 0]} material={darkRailMat}>
            <boxGeometry args={[0.36, 0.88, 0.1]} />
          </mesh>
        </group>
      ))}

      {/* Subtle directional floor arrows (emerald UP on left lane, sky DOWN on right lane) */}
      <mesh position={[-TILE_SIZE * 0.84, 0.15, -0.56]} material={getGlowMat("#a7f3d0", "#10b981", 1.1)}>
        <boxGeometry args={[0.36, 0.02, 0.24]} />
      </mesh>
      <mesh position={[TILE_SIZE * 0.84, riseH + 0.13, 0.56]} material={getGlowMat("#bae6fd", "#0284c7", 1.1)}>
        <boxGeometry args={[0.36, 0.02, 0.24]} />
      </mesh>
    </group>
  );
});

/**
 * Tiny procedural primitive: a unit geometry scaled into place with a cached toon material
 * (darkened by `sh`), or a cached glow material when `gl` > 0. Zero per-mesh GPU allocations.
 */
function P({
  g = UNIT_BOX_GEOM,
  p,
  s,
  c,
  r,
  sh = 1,
  gl = 0,
  e,
  cast = false,
}: {
  g?: THREE.BufferGeometry;
  p: V3;
  s: V3;
  c: string;
  r?: V3;
  sh?: number;
  gl?: number;
  e?: string;
  cast?: boolean;
}) {
  const material =
    gl > 0.01 ? getGlowMat(c, e ?? c, gl) : getToonMaterial(shadeHex(c, sh));
  return (
    <mesh geometry={g} material={material} position={p} scale={s} rotation={r} />
  );
}

interface InteriorProps {
  W: number;
  D: number;
  H: number;
  variant: number;
  /** 0..1 night factor (already 0 when the room's lights are off) */
  glow: number;
  lit: boolean;
  sh: number;
}

/** Glow helper: returns 0 when lights are off so primitives fall back to dark toon materials. */
const lamp = (lit: boolean, base: number, glow: number, k: number) => (lit ? base + glow * k : 0);

// ---------------------------------------------------------------------------
// Food court — 4 unmistakable styles
// ---------------------------------------------------------------------------
const FOODCOURT_FLOOR = ["#f8fafc", "#e9d5a1", "#f1f5f4", "#c2410c"];

const FoodcourtInterior = React.memo(function FoodcourtInterior({ W, D, H, variant, glow, lit, sh }: InteriorProps) {
  const v = ((variant % 4) + 4) % 4;
  const y0 = 0.12;
  if (v === 0) {
    // Classic Burger Diner: checkerboard floor, red booths, chrome grill & neon sign
    const n = 4;
    const tw = (W - 0.3) / n;
    const td = (D - 0.3) / n;
    return (
      <group>
        {Array.from({ length: n * n }, (_, i) => {
          const cx = i % n;
          const cz = Math.floor(i / n);
          return (cx + cz) % 2 === 0 ? (
            <P key={i} p={[-W / 2 + 0.15 + tw * (cx + 0.5), y0 + 0.012, -D / 2 + 0.15 + td * (cz + 0.5)]} s={[tw, 0.012, td]} c="#111827" sh={sh} />
          ) : null;
        })}
        <P p={[0, 0.5, -D / 2 + 0.5]} s={[W * 0.7, 0.76, 0.56]} c="#94a3b8" sh={sh} cast />
        <P p={[0, 0.9, -D / 2 + 0.5]} s={[W * 0.7, 0.05, 0.6]} c="#1f2937" sh={sh} />
        <P p={[-W * 0.12, 0.95, -D / 2 + 0.5]} s={[W * 0.3, 0.04, 0.4]} c="#f97316" e="#ea580c" gl={lamp(lit, 0.9, glow, 0.6)} sh={sh} />
        <P p={[0, H * 0.72, -D / 2 + 0.18]} s={[W * 0.42, 0.34, 0.05]} c="#fb7185" e="#f43f5e" gl={lamp(lit, 1.1, glow, 0.8)} sh={sh} />
        {[-1, 1].map((side) => (
          <group key={side} position={[side * W * 0.27, y0, D * 0.12]}>
            <P p={[0, 0.48, 0]} s={[0.9, 0.06, 0.62]} c="#f8fafc" sh={sh} />
            <P g={UNIT_CYL_GEOM} p={[0, 0.24, 0]} s={[0.08, 0.46, 0.08]} c="#cbd5e1" sh={sh} />
            {[-1, 1].map((z) => (
              <group key={z}>
                <P p={[0, 0.22, z * 0.5]} s={[0.9, 0.22, 0.34]} c="#dc2626" sh={sh} cast />
                <P p={[0, 0.5, z * 0.66]} s={[0.9, 0.5, 0.12]} c="#b91c1c" sh={sh} />
              </group>
            ))}
          </group>
        ))}
        {[-0.6, 0, 0.6].map((x) => (
          <P key={x} g={UNIT_CYL_GEOM} p={[x, 0.32, -D / 2 + 1.05]} s={[0.26, 0.4, 0.26]} c="#ef4444" sh={sh} />
        ))}
      </group>
    );
  }
  if (v === 1) {
    // Japanese Ramen & Sushi Bar: cypress counter, indigo noren curtains, red paper lanterns
    return (
      <group>
        <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c="#e9d5a1" sh={sh} />
        {[-1, 0, 1].map((i) => (
          <P key={i} p={[0, y0 + 0.026, i * D * 0.25]} s={[W - 0.3, 0.004, 0.03]} c="#b08d57" sh={sh} />
        ))}
        <P p={[0, 0.5, -D * 0.12]} s={[W * 0.78, 0.76, 0.5]} c="#d6b98c" sh={sh} cast />
        <P p={[0, 0.9, -D * 0.12]} s={[W * 0.82, 0.06, 0.62]} c="#f5deb3" sh={sh} />
        {[-0.9, -0.3, 0.3, 0.9].map((x, i) => (
          <group key={x}>
            <P g={UNIT_CYL_GEOM} p={[x, 0.98, -D * 0.12]} s={[0.26, 0.12, 0.26]} c={i % 2 ? "#1f2937" : "#b91c1c"} sh={sh} />
            <P g={UNIT_CYL_GEOM} p={[x, 0.34, D * 0.1]} s={[0.3, 0.44, 0.3]} c="#7c2d12" sh={sh} />
          </group>
        ))}
        {[-1, 0, 1].map((i) => (
          <P key={i} p={[i * W * 0.22, H * 0.72, -D / 2 + 0.2]} s={[W * 0.2, H * 0.36, 0.03]} c="#1e3a8a" sh={sh} />
        ))}
        <P p={[0, H * 0.72, -D / 2 + 0.22]} s={[0.24, 0.24, 0.02]} c="#f8fafc" sh={sh} />
        {[-W * 0.32, W * 0.32].map((x) => (
          <group key={x} position={[x, H * 0.62, D * 0.18]}>
            <P g={UNIT_CYL_GEOM} p={[0, 0.4, 0]} s={[0.02, 0.5, 0.02]} c="#1f2937" sh={sh} />
            <P g={UNIT_SPHERE_GEOM} p={[0, 0, 0]} s={[0.36, 0.46, 0.36]} c="#ef4444" e="#dc2626" gl={lamp(lit, 0.9, glow, 1.0)} sh={sh} />
          </group>
        ))}
      </group>
    );
  }
  if (v === 2) {
    // Artisan Bakery Café: mint pastry case, marble espresso bar, round café tables
    return (
      <group>
        <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c="#f1f5f4" sh={sh} />
        <P p={[-W * 0.18, 0.46, -D / 2 + 0.55]} s={[W * 0.46, 0.68, 0.6]} c="#5eead4" sh={sh} cast />
        <P p={[-W * 0.18, 0.92, -D / 2 + 0.55]} s={[W * 0.44, 0.26, 0.54]} c="#ccfbf1" e="#99f6e4" gl={lamp(lit, 0.35, glow, 0.6)} sh={sh} />
        {[-0.55, -0.2, 0.15].map((x, i) => (
          <P key={x} g={UNIT_SPHERE_GEOM} p={[-W * 0.18 + x * 1.4, 0.88, -D / 2 + 0.55]} s={[0.2, 0.12, 0.2]} c={["#f59e0b", "#f472b6", "#a16207"][i]} sh={sh} />
        ))}
        <P p={[W * 0.26, 0.48, -D / 2 + 0.55]} s={[W * 0.34, 0.72, 0.6]} c="#f8fafc" sh={sh} cast />
        <P p={[W * 0.26, 0.86, -D / 2 + 0.5]} s={[0.42, 0.3, 0.34]} c="#d4a017" sh={sh} />
        <P p={[0, H * 0.7, -D / 2 + 0.17]} s={[W * 0.4, 0.5, 0.04]} c="#14532d" sh={sh} />
        {[-1, 1].map((side) => (
          <group key={side} position={[side * W * 0.22, y0, D * 0.16]}>
            <P g={UNIT_CYL_GEOM} p={[0, 0.5, 0]} s={[0.8, 0.05, 0.8]} c="#fef3c7" sh={sh} />
            <P g={UNIT_CYL_GEOM} p={[0, 0.25, 0]} s={[0.08, 0.5, 0.08]} c="#1f2937" sh={sh} />
            {[-1, 1].map((sx) => (
              <P key={sx} p={[sx * 0.58, 0.26, 0]} s={[0.3, 0.06, 0.3]} c="#0d9488" sh={sh} />
            ))}
          </group>
        ))}
      </group>
    );
  }
  // Fiesta Taco Plaza: terracotta tiles, turquoise taco bar, bunting & high-tops
  const n = 3;
  const tw = (W - 0.3) / n;
  const td = (D - 0.3) / n;
  const bunting = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#ec4899", "#f97316"];
  return (
    <group>
      {Array.from({ length: n * n }, (_, i) => (
        <P key={i} p={[-W / 2 + 0.15 + tw * ((i % n) + 0.5), y0 + 0.012, -D / 2 + 0.15 + td * (Math.floor(i / n) + 0.5)]} s={[tw - 0.05, 0.012, td - 0.05]} c={i % 2 ? "#ea580c" : "#c2410c"} sh={sh} />
      ))}
      <P p={[0, 0.48, -D / 2 + 0.55]} s={[W * 0.74, 0.72, 0.6]} c="#14b8a6" sh={sh} cast />
      <P p={[0, 0.87, -D / 2 + 0.55]} s={[W * 0.78, 0.06, 0.66]} c="#fde047" sh={sh} />
      {[-0.7, 0, 0.7].map((x, i) => (
        <P key={x} g={UNIT_HALF_TORUS_GEOM} p={[x, 0.98, -D / 2 + 0.55]} s={[0.32, 0.32, 0.6]} c={["#f59e0b", "#84cc16", "#ef4444"][i]} sh={sh} />
      ))}
      {[-1, 1].map((row) =>
        bunting.map((col, i) => (
          <P
            key={`${row}-${i}`}
            g={UNIT_TRI_GEOM}
            p={[-W * 0.4 + (i * W * 0.8) / (bunting.length - 1), H * 0.85, row * D * 0.15]}
            s={[0.22, 0.26, 0.04]}
            r={[Math.PI, 0, 0]}
            c={col}
            sh={sh}
          />
        )),
      )}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * W * 0.24, y0, D * 0.2]}>
          <P g={UNIT_CYL_GEOM} p={[0, 0.82, 0]} s={[0.6, 0.05, 0.6]} c="#fef08a" sh={sh} />
          <P g={UNIT_CYL_GEOM} p={[0, 0.41, 0]} s={[0.07, 0.82, 0.07]} c="#334155" sh={sh} />
          <P g={UNIT_CYL_GEOM} p={[0.45, 0.5, 0]} s={[0.24, 0.06, 0.24]} c={side > 0 ? "#ec4899" : "#3b82f6"} sh={sh} />
        </group>
      ))}
      <P g={UNIT_CYL_GEOM} p={[W / 2 - 0.4, 0.5, D / 2 - 0.5]} s={[0.18, 0.7, 0.18]} c="#16a34a" sh={sh} />
    </group>
  );
});

// ---------------------------------------------------------------------------
// Hotel restaurant — 4 unmistakable styles
// ---------------------------------------------------------------------------
const RESTAURANT_FLOOR = ["#7f1d1d", "#334155", "#e7d8c3", "#1f2937"];

const RestaurantInterior = React.memo(function RestaurantInterior({ W, D, H, variant, glow, lit, sh }: InteriorProps) {
  const v = ((variant % 4) + 4) % 4;
  const y0 = 0.12;
  const floor = (
    <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c={RESTAURANT_FLOOR[v]} sh={sh} />
  );
  if (v === 0) {
    // French Candlelight Bistro: white-cloth tables, candles, chandelier & wine wall
    return (
      <group>
        {floor}
        <P p={[0, H * 0.5, -D / 2 + 0.22]} s={[W * 0.6, H * 0.6, 0.18]} c="#78350f" sh={sh} />
        {Array.from({ length: 10 }, (_, i) => (
          <P key={i} g={UNIT_CYL_GEOM} p={[-W * 0.27 + (i % 5) * W * 0.135, H * (0.38 + Math.floor(i / 5) * 0.22), -D / 2 + 0.33]} s={[0.12, 0.12, 0.12]} r={[Math.PI / 2, 0, 0]} c={i % 3 ? "#7f1d1d" : "#14532d"} sh={sh} />
        ))}
        {[
          [-W * 0.28, -D * 0.02],
          [0, -D * 0.02],
          [W * 0.28, -D * 0.02],
          [-W * 0.14, D * 0.24],
          [W * 0.16, D * 0.24],
        ].map(([x, z], i) => (
          <group key={i} position={[x, y0, z]}>
            <P g={UNIT_CYL_GEOM} p={[0, 0.56, 0]} s={[0.9, 0.12, 0.9]} c="#fffbeb" sh={sh} cast />
            <P g={UNIT_CYL_GEOM} p={[0, 0.25, 0]} s={[0.16, 0.5, 0.16]} c="#78350f" sh={sh} />
            <P g={UNIT_CYL_GEOM} p={[0, 0.7, 0]} s={[0.1, 0.16, 0.1]} c="#fef08a" e="#f59e0b" gl={lamp(lit, 0.7, glow, 1.2)} sh={sh} />
          </group>
        ))}
        <P g={UNIT_SPHERE_GEOM} p={[0, H * 0.86, 0]} s={[0.7, 0.36, 0.7]} c="#fde68a" e="#fbbf24" gl={lamp(lit, 0.6, glow, 1.1)} sh={sh} />
      </group>
    );
  }
  if (v === 1) {
    // Teppanyaki & Sushi Lounge: slate + bamboo floor, central sizzling grill, bonsai
    return (
      <group>
        {floor}
        {[-2, -1, 0, 1, 2].map((i) => (
          <P key={i} p={[i * W * 0.18, y0 + 0.026, 0]} s={[0.12, 0.006, D - 0.4]} c="#a3e635" sh={sh} />
        ))}
        <P p={[0, 0.48, 0]} s={[W * 0.42, 0.72, D * 0.34]} c="#64748b" sh={sh} cast />
        <P p={[0, 0.86, 0]} s={[W * 0.44, 0.05, D * 0.36]} c="#111827" sh={sh} />
        <P p={[0, 0.9, 0]} s={[W * 0.3, 0.03, D * 0.2]} c="#fb923c" e="#f97316" gl={lamp(lit, 1.0, glow, 0.6)} sh={sh} />
        {[-0.5, 0, 0.5].map((x) => (
          <P key={x} g={UNIT_SPHERE_GEOM} p={[x, 0.98, 0]} s={[0.16, 0.08, 0.16]} c="#fde68a" sh={sh} />
        ))}
        {[-1, 1].map((z) =>
          [-0.9, 0, 0.9].map((x) => (
            <P key={`${z}${x}`} g={UNIT_CYL_GEOM} p={[x, 0.34, z * D * 0.3]} s={[0.32, 0.44, 0.32]} c="#1f2937" sh={sh} />
          )),
        )}
        <P p={[0, 0.48, -D / 2 + 0.4]} s={[W * 0.7, 0.7, 0.4]} c="#d6b98c" sh={sh} />
        <group position={[W / 2 - 0.55, y0, -D / 2 + 0.55]}>
          <P g={UNIT_CYL_GEOM} p={[0, 0.16, 0]} s={[0.5, 0.3, 0.5]} c="#57534e" sh={sh} />
          <P g={UNIT_CYL_GEOM} p={[0.05, 0.5, 0]} s={[0.08, 0.5, 0.08]} c="#78350f" sh={sh} r={[0, 0, 0.3]} />
          <P g={UNIT_SPHERE_GEOM} p={[-0.1, 0.8, 0]} s={[0.55, 0.3, 0.45]} c="#15803d" sh={sh} />
          <P g={UNIT_SPHERE_GEOM} p={[0.22, 0.66, 0.05]} s={[0.36, 0.22, 0.32]} c="#16a34a" sh={sh} />
        </group>
        <P p={[-W * 0.3, H * 0.66, -D / 2 + 0.18]} s={[0.9, 0.6, 0.04]} c="#fef2f2" e="#fecaca" gl={lamp(lit, 0.3, glow, 0.6)} sh={sh} />
      </group>
    );
  }
  if (v === 2) {
    // Italian Brick-Oven Trattoria: travertine floor, domed brick oven with embers, wine-red tables
    return (
      <group>
        {floor}
        <group position={[-W * 0.28, y0, -D / 2 + 0.85]}>
          <P p={[0, 0.3, 0]} s={[1.5, 0.6, 1.3]} c="#9a3412" sh={sh} cast />
          <P g={UNIT_DOME_GEOM} p={[0, 0.6, 0]} s={[1.4, 1.2, 1.2]} c="#b45309" sh={sh} cast />
          <P p={[0, 0.82, 0.56]} s={[0.56, 0.42, 0.1]} c="#111827" sh={sh} />
          <P p={[0, 0.7, 0.5]} s={[0.44, 0.1, 0.1]} c="#f97316" e="#ea580c" gl={lamp(lit, 1.3, glow, 0.6)} sh={sh} />
          <P g={UNIT_CYL_GEOM} p={[0.3, 1.5, -0.2]} s={[0.22, 0.6, 0.22]} c="#7c2d12" sh={sh} />
        </group>
        <P p={[W * 0.22, 0.48, -D / 2 + 0.45]} s={[W * 0.36, 0.7, 0.5]} c="#78350f" sh={sh} />
        {[
          [-W * 0.18, D * 0.18],
          [W * 0.08, D * 0.05],
          [W * 0.32, D * 0.24],
        ].map(([x, z], i) => (
          <group key={i} position={[x, y0, z]}>
            <P p={[0, 0.52, 0]} s={[0.86, 0.06, 0.86]} c="#9f1239" sh={sh} cast />
            <P p={[0.18, 0.555, 0.18]} s={[0.3, 0.01, 0.3]} c="#f8fafc" sh={sh} />
            <P g={UNIT_CYL_GEOM} p={[0, 0.25, 0]} s={[0.1, 0.5, 0.1]} c="#44403c" sh={sh} />
            {[-1, 1].map((s) => (
              <P key={s} p={[s * 0.6, 0.3, 0]} s={[0.32, 0.06, 0.32]} c="#a16207" sh={sh} />
            ))}
            <P g={UNIT_CYL_GEOM} p={[0, 0.66, 0]} s={[0.08, 0.2, 0.08]} c="#14532d" sh={sh} />
          </group>
        ))}
        <P g={UNIT_SPHERE_GEOM} p={[W * 0.1, H * 0.84, 0]} s={[0.36, 0.3, 0.36]} c="#fef3c7" e="#fbbf24" gl={lamp(lit, 0.5, glow, 1.0)} sh={sh} />
      </group>
    );
  }
  // Modern Sky Steakhouse: charcoal floor, curved leather booths, illuminated cocktail bar
  return (
    <group>
      {floor}
      <P p={[0, 0.5, -D / 2 + 0.5]} s={[W * 0.7, 0.76, 0.5]} c="#111827" sh={sh} cast />
      <P p={[0, 0.3, -D / 2 + 0.76]} s={[W * 0.68, 0.06, 0.02]} c="#fbbf24" e="#f59e0b" gl={lamp(lit, 1.1, glow, 0.6)} sh={sh} />
      <P p={[0, 0.9, -D / 2 + 0.5]} s={[W * 0.74, 0.05, 0.56]} c="#78350f" sh={sh} />
      <P p={[0, H * 0.62, -D / 2 + 0.2]} s={[W * 0.66, H * 0.42, 0.06]} c="#1e3a8a" e="#3b82f6" gl={lamp(lit, 0.55, glow, 0.8)} sh={sh} />
      {Array.from({ length: 8 }, (_, i) => (
        <P key={i} g={UNIT_CYL_GEOM} p={[-W * 0.28 + i * W * 0.08, H * 0.55, -D / 2 + 0.28]} s={[0.1, 0.3, 0.1]} c={i % 2 ? "#f59e0b" : "#e2e8f0"} sh={sh} />
      ))}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * W * 0.24, y0, D * 0.12]}>
          <P g={UNIT_HALF_TORUS_GEOM} p={[0, 0.3, 0]} s={[1.5, 1.5, 2.2]} r={[-Math.PI / 2, 0, Math.PI]} c="#7c2d12" sh={sh} cast />
          <P g={UNIT_CYL_GEOM} p={[0, 0.5, 0.1]} s={[0.76, 0.06, 0.76]} c="#e5e7eb" sh={sh} />
          <P g={UNIT_CYL_GEOM} p={[0, 0.25, 0.1]} s={[0.1, 0.5, 0.1]} c="#1f2937" sh={sh} />
        </group>
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Residential condo — 4 unmistakable styles
// ---------------------------------------------------------------------------
const RESIDENTIAL_FLOOR = ["#f5e6c8", "#7c4a2d", "#d9c88a", "#f5f0e6"];

const ResidentialInterior = React.memo(function ResidentialInterior({ W, D, H, variant, glow, lit, sh }: InteriorProps) {
  const v = ((variant % 4) + 4) % 4;
  const y0 = 0.12;
  if (v === 0) {
    // Scandinavian Minimalist Loft: birch floor, cream L-sofa, sage rug, oak bed
    return (
      <group>
        <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c="#f5e6c8" sh={sh} />
        <P p={[-W * 0.12, y0 + 0.03, D * 0.06]} s={[1.9, 0.02, 1.4]} c="#a3b18a" sh={sh} />
        <group position={[-W * 0.22, y0, -D * 0.12]}>
          <P p={[0, 0.2, 0]} s={[1.7, 0.3, 0.7]} c="#f5f0e1" sh={sh} cast />
          <P p={[0, 0.45, -0.28]} s={[1.7, 0.4, 0.16]} c="#ebe3cf" sh={sh} />
          <P p={[0.62, 0.2, 0.6]} s={[0.5, 0.3, 0.9]} c="#f5f0e1" sh={sh} />
        </group>
        <P p={[-W * 0.12, 0.32, D * 0.12]} s={[0.7, 0.05, 0.5]} c="#c8a165" sh={sh} />
        <group position={[W * 0.26, y0, -D * 0.1]}>
          <P p={[0, 0.18, 0]} s={[1.5, 0.26, 1.9]} c="#c8a165" sh={sh} cast />
          <P p={[0, 0.36, 0.1]} s={[1.4, 0.12, 1.6]} c="#ffffff" sh={sh} />
          <P p={[0, 0.5, -0.88]} s={[1.5, 0.56, 0.12]} c="#a47148" sh={sh} />
        </group>
        <P g={UNIT_CONE_GEOM} p={[-W * 0.12, H * 0.84, D * 0.06]} s={[0.4, 0.3, 0.4]} c="#fef3c7" e="#fbbf24" gl={lamp(lit, 0.45, glow, 1.1)} sh={sh} />
        <P g={UNIT_CYL_GEOM} p={[W / 2 - 0.45, 0.3, D / 2 - 0.5]} s={[0.3, 0.36, 0.3]} c="#e7e5e4" sh={sh} />
        <P g={UNIT_SPHERE_GEOM} p={[W / 2 - 0.45, 0.68, D / 2 - 0.5]} s={[0.46, 0.5, 0.46]} c="#4d7c0f" sh={sh} />
      </group>
    );
  }
  if (v === 1) {
    // Mid-Century Walnut Modern Flat: walnut floor, burnt-orange sofa, teal rug, brass floor lamp
    return (
      <group>
        <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c="#7c4a2d" sh={sh} />
        <P g={UNIT_CYL_GEOM} p={[-W * 0.14, y0 + 0.03, D * 0.06]} s={[2.0, 0.02, 1.5]} c="#0f766e" sh={sh} />
        <group position={[-W * 0.18, y0, -D * 0.16]}>
          <P p={[0, 0.3, 0]} s={[1.8, 0.24, 0.66]} c="#c2410c" sh={sh} cast />
          <P p={[0, 0.56, -0.26]} s={[1.8, 0.34, 0.14]} c="#c2410c" sh={sh} />
          {[-0.8, 0.8].map((x) => (
            <P key={x} g={UNIT_CYL_GEOM} p={[x, 0.09, 0]} s={[0.05, 0.18, 0.05]} c="#3f2a1d" sh={sh} />
          ))}
        </group>
        <P g={UNIT_CYL_GEOM} p={[-W * 0.14, 0.3, D * 0.1]} s={[0.7, 0.05, 0.7]} c="#a16207" sh={sh} />
        <group position={[-W * 0.42, y0, -D * 0.22]}>
          <P g={UNIT_CYL_GEOM} p={[0, 0.7, 0]} s={[0.04, 1.4, 0.04]} c="#d4a017" sh={sh} />
          <P g={UNIT_CONE_GEOM} p={[0.15, 1.36, 0.1]} s={[0.36, 0.3, 0.36]} c="#fde68a" e="#fbbf24" gl={lamp(lit, 0.5, glow, 1.2)} sh={sh} />
        </group>
        <P p={[W * 0.06, 0.4, -D / 2 + 0.35]} s={[1.3, 0.5, 0.4]} c="#5b3a26" sh={sh} />
        <group position={[W * 0.3, y0, -D * 0.08]}>
          <P p={[0, 0.2, 0]} s={[1.5, 0.28, 1.9]} c="#5b3a26" sh={sh} cast />
          <P p={[0, 0.38, 0.1]} s={[1.4, 0.1, 1.6]} c="#f5f5f4" sh={sh} />
          <P p={[0, 0.44, 0.45]} s={[1.42, 0.06, 0.7]} c="#ca8a04" sh={sh} />
        </group>
      </group>
    );
  }
  if (v === 2) {
    // Japanese Tatami & Shoji Suite: tatami grid, chabudai & zabuton, shoji, futon & bonsai
    const cols = 4;
    const rows = 2;
    const mw = (W - 0.4) / cols;
    const md = (D - 0.4) / rows;
    return (
      <group>
        <P p={[0, y0 + 0.008, 0]} s={[W - 0.3, 0.008, D - 0.3]} c="#3f6212" sh={sh} />
        {Array.from({ length: cols * rows }, (_, i) => (
          <P key={i} p={[-W / 2 + 0.2 + mw * ((i % cols) + 0.5), y0 + 0.024, -D / 2 + 0.2 + md * (Math.floor(i / cols) + 0.5)]} s={[mw - 0.06, 0.02, md - 0.06]} c={i % 2 ? "#d9c88a" : "#cdbb7a"} sh={sh} />
        ))}
        <P p={[-W * 0.12, 0.26, D * 0.04]} s={[1.0, 0.07, 0.7]} c="#78350f" sh={sh} cast />
        <P p={[-W * 0.12, 0.14, D * 0.04]} s={[0.8, 0.16, 0.5]} c="#57301b" sh={sh} />
        {[
          [-0.75, 0],
          [0.75, 0],
          [0, 0.6],
        ].map(([x, z]) => (
          <P key={`${x}${z}`} p={[-W * 0.12 + x, y0 + 0.07, D * 0.04 + z]} s={[0.46, 0.08, 0.46]} c="#3730a3" sh={sh} />
        ))}
        <group position={[0, H * 0.48 + 0.1, -D / 2 + 0.2]}>
          <P p={[0, 0, 0]} s={[W * 0.6, H * 0.8, 0.04]} c="#fafaf9" e="#fef3c7" gl={lamp(lit, 0.25, glow, 0.7)} sh={sh} />
          {[-2, -1, 0, 1, 2].map((i) => (
            <P key={`v${i}`} p={[i * W * 0.12, 0, 0.03]} s={[0.04, H * 0.8, 0.02]} c="#78350f" sh={sh} />
          ))}
          {[-1, 0, 1].map((i) => (
            <P key={`h${i}`} p={[0, i * H * 0.22, 0.03]} s={[W * 0.6, 0.04, 0.02]} c="#78350f" sh={sh} />
          ))}
        </group>
        <group position={[W * 0.28, y0, -D * 0.04]}>
          <P p={[0, 0.06, 0]} s={[1.2, 0.1, 1.8]} c="#f8fafc" sh={sh} />
          <P p={[0, 0.13, 0.25]} s={[1.18, 0.06, 1.1]} c="#1d4ed8" sh={sh} />
          <P p={[0, 0.14, -0.68]} s={[0.6, 0.1, 0.3]} c="#e2e8f0" sh={sh} />
        </group>
        <group position={[-W / 2 + 0.5, y0, -D / 2 + 0.55]}>
          <P g={UNIT_CYL_GEOM} p={[0, 0.1, 0]} s={[0.36, 0.18, 0.36]} c="#57534e" sh={sh} />
          <P g={UNIT_SPHERE_GEOM} p={[0.05, 0.4, 0]} s={[0.46, 0.24, 0.36]} c="#15803d" sh={sh} />
        </group>
        <P p={[W / 2 - 0.45, 0.42, D / 2 - 0.5]} s={[0.32, 0.6, 0.32]} c="#fef9c3" e="#fde047" gl={lamp(lit, 0.5, glow, 1.1)} sh={sh} />
      </group>
    );
  }
  // Penthouse Marble Luxury Suite: cream marble, navy sectional, gold table, canopy bed, fireplace/TV wall
  return (
    <group>
      <P p={[0, y0 + 0.012, 0]} s={[W - 0.3, 0.012, D - 0.3]} c="#f5f0e6" sh={sh} />
      <P p={[0, y0 + 0.026, 0]} s={[W - 0.5, 0.004, 0.05]} c="#d4a017" sh={sh} />
      <P p={[-W * 0.2, y0 + 0.026, 0]} s={[0.05, 0.004, D - 0.5]} c="#d4a017" sh={sh} />
      <group position={[-W * 0.2, y0, D * 0.02]}>
        <P p={[0, 0.2, 0.3]} s={[1.9, 0.3, 0.7]} c="#1e3a8a" sh={sh} cast />
        <P p={[0, 0.45, 0.58]} s={[1.9, 0.4, 0.16]} c="#1e3a8a" sh={sh} />
        <P p={[-0.8, 0.2, -0.3]} s={[0.6, 0.3, 0.9]} c="#1e40af" sh={sh} />
        <P g={UNIT_CYL_GEOM} p={[0.2, 0.3, -0.45]} s={[0.7, 0.06, 0.7]} c="#d4a017" sh={sh} />
      </group>
      <group position={[-W * 0.2, 0, -D / 2 + 0.2]}>
        <P p={[0, H * 0.45, 0]} s={[2.0, H * 0.8, 0.14]} c="#1f2937" sh={sh} />
        <P p={[0, 0.45, 0.08]} s={[1.2, 0.3, 0.04]} c="#fb923c" e="#f97316" gl={lamp(lit, 1.0, glow, 0.6)} sh={sh} />
        <P p={[0, H * 0.6, 0.08]} s={[1.4, 0.7, 0.03]} c="#0f172a" e="#38bdf8" gl={lamp(lit, 0.35, glow, 0.5)} sh={sh} />
      </group>
      <group position={[W * 0.28, y0, -D * 0.08]}>
        <P p={[0, 0.22, 0]} s={[1.5, 0.3, 1.9]} c="#e7e5e4" sh={sh} cast />
        <P p={[0, 0.42, 0.1]} s={[1.42, 0.12, 1.6]} c="#ffffff" sh={sh} />
        <P p={[0, 0.48, 0.5]} s={[1.44, 0.06, 0.6]} c="#1e3a8a" sh={sh} />
        {[
          [-0.7, -0.9],
          [0.7, -0.9],
          [-0.7, 0.9],
          [0.7, 0.9],
        ].map(([x, z]) => (
          <P key={`${x}${z}`} g={UNIT_CYL_GEOM} p={[x, H * 0.4, z]} s={[0.06, H * 0.8, 0.06]} c="#d4a017" sh={sh} />
        ))}
        <P p={[0, H * 0.8, 0]} s={[1.5, 0.06, 1.9]} c="#fef3c7" sh={sh} />
      </group>
      <P g={UNIT_SPHERE_GEOM} p={[-W * 0.2, H * 0.86, D * 0.05]} s={[0.5, 0.26, 0.5]} c="#fef9c3" e="#facc15" gl={lamp(lit, 0.6, glow, 1.0)} sh={sh} />
    </group>
  );
});

// ---------------------------------------------------------------------------
// Indoor Ski Slope (3×2×2 double-height Snow Dome)
// ---------------------------------------------------------------------------
const SkiInterior = React.memo(function SkiInterior({ W, D, H, glow, lit, sh }: Omit<InteriorProps, "variant">) {
  const y0 = 0.12;
  const run = W * 0.72;
  const rise = Math.max(1.2, H * 0.72);
  const slopeD = D * 0.62;
  const slopeZ = -D / 2 + 0.15 + slopeD / 2;
  const x0 = -W / 2 + 0.15;
  const surfaceY = (x: number) => y0 + rise * (1 - (x - x0) / run);
  const gates = [0.22, 0.42, 0.62, 0.82];
  return (
    <group>
      <P p={[0, y0 + 0.02, 0]} s={[W - 0.3, 0.03, D - 0.3]} c="#f8fafc" sh={sh} />
      {/* Sloped snow mountain run descending from the upper floor */}
      <P g={UNIT_WEDGE_GEOM} p={[x0 + run / 2, y0 + rise / 2, slopeZ]} s={[run, rise, slopeD]} c="#e0f2fe" sh={sh} cast />
      <P g={UNIT_WEDGE_GEOM} p={[x0 + run / 2, y0 + rise / 2 + 0.03, slopeZ]} s={[run, rise, slopeD * 0.6]} c="#ffffff" sh={sh} />
      {/* Start hut deck on the upper level */}
      <P p={[x0 + 0.4, y0 + rise + 0.04, slopeZ]} s={[0.8, 0.08, slopeD]} c="#94a3b8" sh={sh} />
      {/* Red / blue slalom gates */}
      {gates.map((f, i) => {
        const x = x0 + run * f;
        const z = slopeZ + (i % 2 ? 0.45 : -0.45);
        const col = i % 2 ? "#2563eb" : "#dc2626";
        return (
          <group key={i} position={[x, surfaceY(x), z]}>
            <P g={UNIT_CYL_GEOM} p={[0, 0.3, 0]} s={[0.05, 0.6, 0.05]} c={col} sh={sh} />
            <P p={[0.12, 0.48, 0]} s={[0.24, 0.18, 0.02]} c={col} sh={sh} />
          </group>
        );
      })}
      {/* Pine trees */}
      {[
        [x0 + run * 0.12, slopeZ - slopeD * 0.38],
        [x0 + run * 0.5, slopeZ - slopeD * 0.4],
        [W / 2 - 0.5, -D / 2 + 0.5],
        [x0 + 0.4, D / 2 - 0.6],
      ].map(([x, z], i) => {
        const base = i < 2 ? surfaceY(x) : y0;
        return (
          <group key={i} position={[x, base, z]}>
            <P g={UNIT_CYL_GEOM} p={[0, 0.12, 0]} s={[0.1, 0.24, 0.1]} c="#78350f" sh={sh} />
            <P g={UNIT_CONE_GEOM} p={[0, 0.48, 0]} s={[0.52, 0.56, 0.52]} c="#166534" sh={sh} />
            <P g={UNIT_CONE_GEOM} p={[0, 0.8, 0]} s={[0.36, 0.42, 0.36]} c="#15803d" sh={sh} />
            <P g={UNIT_CONE_GEOM} p={[0, 0.98, 0]} s={[0.18, 0.16, 0.18]} c="#f8fafc" sh={sh} />
          </group>
        );
      })}
      {/* Cozy wooden alpine chalet at the base */}
      <group position={[W / 2 - 1.0, y0, D / 2 - 0.95]}>
        <P p={[0, 0.42, 0]} s={[1.3, 0.84, 0.95]} c="#92400e" sh={sh} cast />
        <P p={[-0.34, 1.02, 0]} s={[0.86, 0.1, 1.1]} r={[0, 0, 0.62]} c="#f1f5f9" sh={sh} />
        <P p={[0.34, 1.02, 0]} s={[0.86, 0.1, 1.1]} r={[0, 0, -0.62]} c="#f1f5f9" sh={sh} />
        <P p={[0.22, 0.32, 0.48]} s={[0.3, 0.52, 0.04]} c="#451a03" sh={sh} />
        <P p={[-0.3, 0.52, 0.48]} s={[0.34, 0.26, 0.03]} c="#fde68a" e="#f59e0b" gl={lamp(lit, 0.7, glow, 1.0)} sh={sh} />
        <P p={[0.4, 1.25, -0.2]} s={[0.16, 0.36, 0.16]} c="#57534e" sh={sh} />
      </group>
      {/* Cool snow-dome uplights along the ceiling */}
      {[-1, 0, 1].map((i) => (
        <P key={i} p={[i * W * 0.3, H - 0.18, 0]} s={[0.9, 0.06, 0.24]} c="#e0f2fe" e="#7dd3fc" gl={lamp(lit, 0.6, glow, 0.8)} sh={sh} />
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Open-air 1×1 tiles: Sky Garden, Car Road, Car Ramp & Car Park bay
// ---------------------------------------------------------------------------
const SEASON_CANOPY: Record<Season, [string, string]> = {
  spring: ["#22a35a", "#4ade80"],
  summer: ["#16a34a", "#22c55e"],
  autumn: ["#c2410c", "#f59e0b"],
  winter: ["#3f6b4f", "#5b8a6b"],
};
const SPRING_BLOSSOMS: ReadonlyArray<V3> = [
  [-0.22, 0.4, 0.18],
  [0.2, 0.3, -0.2],
  [0.02, 0.62, -0.08],
  [-0.1, 0.18, -0.28],
  [0.28, 0.5, 0.12],
];
const AUTUMN_CLUSTERS: ReadonlyArray<V3> = [
  [-0.24, 0.36, 0.16],
  [0.22, 0.26, -0.18],
  [0.04, 0.6, 0.12],
];

const GardenTile = React.memo(function GardenTile({
  w,
  d,
  variant,
  glow,
  season = "summer",
  phase = 0,
}: {
  w: number;
  d: number;
  variant: number;
  glow: number;
  season?: Season;
  phase?: number;
}) {
  const m = variant % 2 ? -1 : 1;
  const flower = ["#f472b6", "#facc15", "#f87171", "#c084fc"][variant % 4];
  const [canopyA, canopyB] = SEASON_CANOPY[season];
  return (
    <group>
      <P p={[0, 0.135, 0]} s={[w - 0.12, 0.03, d - 0.12]} c="#4ade80" />
      {[-0.55, 0, 0.55].map((t, i) => (
        <P key={i} g={UNIT_CYL_GEOM} p={[t * m, 0.16, t * 0.9]} s={[0.36, 0.03, 0.3]} c="#d6d3d1" />
      ))}
      <group position={[-0.5 * m, 0.15, -0.5]}>
        <P g={UNIT_CYL_GEOM} p={[0, 0.3, 0]} s={[0.12, 0.6, 0.12]} c="#78350f" cast />
        {/* Canopy sways gently in the wind (stronger & faster in rain) with seasonal foliage tint */}
        <SwayGroup phase={phase} amp={0.05} position={[0, 0.5, 0]}>
          <P g={UNIT_SPHERE_GEOM} p={[0, 0.28, 0]} s={[0.7, 0.6, 0.7]} c={canopyA} cast />
          <P g={UNIT_SPHERE_GEOM} p={[0.12 * m, 0.48, 0.1]} s={[0.4, 0.36, 0.4]} c={canopyB} />
          {season !== "winter" && (
            <P
              g={UNIT_SPHERE_GEOM}
              p={[0.25 * m, 0.22, 0.22]}
              s={[0.12, 0.12, 0.12]}
              c={season === "autumn" ? "#b45309" : flower}
            />
          )}
          {season === "spring" &&
            SPRING_BLOSSOMS.map((bp, i) => (
              <P
                key={i}
                g={UNIT_SPHERE_GEOM}
                p={[bp[0] * m, bp[1], bp[2]]}
                s={[0.13, 0.11, 0.13]}
                c={i % 2 ? "#fbcfe8" : "#f9a8d4"}
              />
            ))}
          {season === "autumn" &&
            AUTUMN_CLUSTERS.map((bp, i) => (
              <P
                key={i}
                g={UNIT_SPHERE_GEOM}
                p={[bp[0] * m, bp[1], bp[2]]}
                s={[0.16, 0.13, 0.16]}
                c={i % 2 ? "#ea580c" : "#b45309"}
              />
            ))}
          {season === "winter" && (
            <>
              <P g={UNIT_DOME_GEOM} p={[0, 0.44, 0]} s={[0.6, 0.26, 0.6]} c="#f8fafc" />
              <P g={UNIT_DOME_GEOM} p={[0.12 * m, 0.62, 0.1]} s={[0.34, 0.16, 0.34]} c="#ffffff" />
            </>
          )}
        </SwayGroup>
      </group>
      {season === "autumn" && (
        <>
          <P p={[-0.2 * m, 0.152, -0.15]} s={[0.12, 0.01, 0.08]} c="#ea580c" r={[0, 0.6, 0]} />
          <P p={[-0.7 * m, 0.152, -0.1]} s={[0.1, 0.01, 0.07]} c="#b45309" r={[0, -0.4, 0]} />
        </>
      )}
      {season === "winter" && (
        <P g={UNIT_DOME_GEOM} p={[0.6 * m, 0.34, -0.55]} s={[0.36, 0.12, 0.32]} c="#f8fafc" />
      )}
      <P g={UNIT_SPHERE_GEOM} p={[0.6 * m, 0.24, -0.55]} s={[0.38, 0.26, 0.34]} c="#15803d" />
      <P g={UNIT_SPHERE_GEOM} p={[0.62 * m, 0.35, -0.5]} s={[0.12, 0.12, 0.12]} c={flower} />
      <group position={[0.45 * m, 0.15, 0.55]} rotation={[0, m > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
        <P p={[0, 0.26, 0]} s={[0.72, 0.06, 0.26]} c="#b45309" />
        <P p={[0, 0.44, -0.12]} s={[0.72, 0.2, 0.05]} c="#92400e" />
        {[-0.3, 0.3].map((x) => (
          <P key={x} p={[x, 0.12, 0]} s={[0.06, 0.24, 0.22]} c="#334155" />
        ))}
      </group>
      <group position={[-0.72 * m, 0.15, 0.72]}>
        <P g={UNIT_CYL_GEOM} p={[0, 0.25, 0]} s={[0.08, 0.5, 0.08]} c="#1f2937" />
        <P p={[0, 0.56, 0]} s={[0.16, 0.16, 0.16]} c="#fef3c7" e="#fbbf24" gl={0.35 + glow * 1.4} />
      </group>
    </group>
  );
});

const RoadTile = React.memo(function RoadTile({ w, d, mask }: { w: number; d: number; mask: number }) {
  const dirs: Array<{ bit: number; dx: number; dz: number }> = [
    { bit: MASK_N, dx: 0, dz: -1 },
    { bit: MASK_E, dx: 1, dz: 0 },
    { bit: MASK_S, dx: 0, dz: 1 },
    { bit: MASK_W, dx: -1, dz: 0 },
  ];
  const linked = dirs.filter((x) => (mask & x.bit) !== 0);
  const arms = linked.length ? linked : [dirs[1], dirs[3]];
  return (
    <group>
      {arms.map(({ bit, dx, dz }) => (
        <P key={bit} p={[dx * w * 0.3, 0.128, dz * d * 0.3]} s={[dx ? w * 0.22 : 0.09, 0.01, dz ? d * 0.22 : 0.09]} c="#facc15" />
      ))}
      <P p={[0, 0.128, 0]} s={[0.09, 0.01, 0.09]} c="#facc15" />
      {dirs
        .filter((x) => (mask & x.bit) === 0)
        .map(({ bit, dx, dz }) => (
          <group key={`edge-${bit}`}>
            <P p={[dx * (w / 2 - 0.14), 0.15, dz * (d / 2 - 0.14)]} s={[dx ? 0.22 : w - 0.02, 0.06, dz ? 0.22 : d - 0.02]} c="#cbd5e1" />
            <P p={[dx * (w / 2 - 0.27), 0.128, dz * (d / 2 - 0.27)]} s={[dx ? 0.05 : w - 0.3, 0.01, dz ? 0.05 : d - 0.3]} c="#f8fafc" />
          </group>
        ))}
    </group>
  );
});

const CarRampTile = React.memo(function CarRampTile({ w, d, flip }: { w: number; d: number; flip: boolean }) {
  const alongX = w >= d;
  const L = alongX ? w : d;
  const S = alongX ? d : w;
  const rise = FLOOR_HEIGHT;
  // Wedge is high at local -X; flip=true means the ramp climbs toward the max col/row end.
  // LOW end (local +X) sits flush on the B2 slab (lowApproach); HIGH end (local -X) meets B1 (highExit).
  const rotY = (alongX ? 0 : -Math.PI / 2) + (flip ? Math.PI : 0);
  const angle = Math.atan2(rise, L);
  const slopeLen = Math.hypot(L, rise);
  const stripes = 8;
  const chevrons = [-0.32, -0.08, 0.16, 0.38];
  return (
    <group rotation={[0, rotY, 0]}>
      {/* Concrete wedge rising toward local -X (the upper floor end) */}
      <P g={UNIT_WEDGE_GEOM} p={[0, 0.12 + rise / 2, 0]} s={[L - 0.04, rise, S - 0.3]} c="#64748b" cast />
      {/* Solid side safety curbs (full-height walls along both long sides: no side entry/exit) */}
      {[-1, 1].map((side) => (
        <P
          key={`curb-${side}`}
          g={UNIT_WEDGE_GEOM}
          p={[0, 0.12 + (rise + 0.32) / 2, side * (S / 2 - 0.08)]}
          s={[L - 0.04, rise + 0.32, 0.14]}
          c="#94a3b8"
        />
      ))}
      <group position={[0, 0.12 + rise / 2, 0]} rotation={[0, 0, -angle]}>
        {/* Painted uphill chevrons (pointing toward the B1 exit at local -X) */}
        {chevrons.map((t, i) =>
          [-1, 1].map((sd) => (
            <P
              key={`chev-${i}-${sd}`}
              p={[t * slopeLen + 0.12, 0.03, sd * 0.13]}
              s={[0.42, 0.015, 0.09]}
              r={[0, -sd * (Math.PI / 4), 0]}
              c="#f8fafc"
            />
          )),
        )}
        {/* Hazard-striped curb tops */}
        {[-1, 1].map((side) =>
          Array.from({ length: stripes }, (_, i) => (
            <P
              key={`${side}-${i}`}
              p={[-slopeLen / 2 + (slopeLen / stripes) * (i + 0.5), 0.2, side * (S / 2 - 0.08)]}
              s={[slopeLen / stripes, 0.06, 0.18]}
              c={i % 2 ? "#111827" : "#facc15"}
            />
          )),
        )}
      </group>
      {/* LOW end (B2 entry): green threshold strip on the B2 slab */}
      <P p={[L / 2 - 0.08, 0.135, 0]} s={[0.12, 0.02, S - 0.44]} c="#22c55e" e="#16a34a" gl={0.8} />
      {/* HIGH end (B1 exit): amber threshold strip flush with the B1 slab */}
      <P p={[-L / 2 + 0.08, 0.135 + rise, 0]} s={[0.12, 0.02, S - 0.44]} c="#fbbf24" e="#f59e0b" gl={0.8} />
    </group>
  );
});

let parkingMarkMat: THREE.MeshBasicMaterial | null = null;
function getParkingMarkMat(): THREE.MeshBasicMaterial | null {
  if (parkingMarkMat) return parkingMarkMat;
  const tex = getBadgeTexture("P", "#1d4ed8", "#ffffff", "#bfdbfe");
  if (!tex) return null;
  parkingMarkMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  parkingMarkMat.userData.shared = true;
  return parkingMarkMat;
}

const CarparkTile = React.memo(function CarparkTile({ w, d }: { w: number; d: number }) {
  const mark = getParkingMarkMat();
  return (
    <group>
      {[-1, 1].map((s) => (
        <P key={s} p={[s * (w / 2 - 0.12), 0.128, -0.05]} s={[0.08, 0.01, d - 0.3]} c="#f8fafc" />
      ))}
      <P p={[0, 0.128, -d / 2 + 0.12]} s={[w - 0.16, 0.01, 0.08]} c="#f8fafc" />
      <P p={[0, 0.17, -d / 2 + 0.42]} s={[w * 0.5, 0.09, 0.14]} c="#facc15" />
      {mark && (
        <mesh geometry={UNIT_PLANE_GEOM} material={mark} position={[0, 0.132, d * 0.22]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.8, 0.36, 1]} />
      )}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Floor-Planning Attractiveness Heatmap (overlayMode === "zones")
// ---------------------------------------------------------------------------
const ATTRACT_TENANTS: ReadonlySet<RoomType> = new Set<RoomType>([
  "commercial",
  "residential",
  "hotel",
  "hotel_single",
  "mall",
  "foodcourt",
  "cinema",
  "ski",
  "arcade",
  "sport_center",
  "kid_center",
  "gym",
  "pool",
  "conference",
  "hotel_restaurant",
]);
const ATTRACT_INFRA: ReadonlySet<RoomType> = new Set<RoomType>([
  "corridor",
  "lobby",
  "stairs",
  "road",
  "car_ramp",
  "carpark",
]);
const ATTRACT_STOPS: ReadonlyArray<[number, THREE.Color]> = [
  [-20, new THREE.Color("#b91c1c")],
  [-8, new THREE.Color("#f97316")],
  [0, new THREE.Color("#f59e0b")],
  [10, new THREE.Color("#10b981")],
  [24, new THREE.Color("#facc15")],
];
const attractColorCache = new Map<number, string>();
const _attract = new THREE.Color();

function attractivenessColor(score: number): string {
  const s = Math.max(-20, Math.min(24, Math.round(score)));
  const hit = attractColorCache.get(s);
  if (hit) return hit;
  let out = ATTRACT_STOPS[ATTRACT_STOPS.length - 1][1];
  for (let i = 0; i < ATTRACT_STOPS.length - 1; i++) {
    const [a, ca] = ATTRACT_STOPS[i];
    const [b, cb] = ATTRACT_STOPS[i + 1];
    if (s <= b) {
      out = _attract.copy(ca).lerp(cb, (s - a) / (b - a));
      break;
    }
  }
  const hex = `#${out.getHexString()}`;
  attractColorCache.set(s, hex);
  return hex;
}

/**
 * Floor-planning attractiveness: radiant emerald-gold for rooms lifted by gardens, windows &
 * amenities vs warning orange-crimson for noise-penalised / unreachable rooms. Gardens glow as
 * zen sources, plant rooms as noise sources and service rooms as gold amenity sources.
 */
function getAttractiveness(room: RoomInstance): { color: string; label: string | null; radiant: boolean } | null {
  if (ATTRACT_INFRA.has(room.type)) return null;
  if (room.type === "garden") return { color: "#34d399", label: null, radiant: true };
  if (!ATTRACT_TENANTS.has(room.type)) return { color: "#fbbf24", label: null, radiant: false };
  const tags = room.synergyTags ?? [];
  const score =
    room.synergyBonus ??
    tags.reduce(
      (acc, t) => acc + (t === "noise_penalty" || t === "no_corridor" || t === "no_hotel_counter" ? -12 : 8),
      0,
    );
  const s = Math.round(score);
  return {
    color: attractivenessColor(s),
    label: `${s > 0 ? "+" : ""}${s}%`,
    radiant: s >= 15,
  };
}

const leaseTextureCache = new Map<string, THREE.CanvasTexture>();

/** Bold cartoon "FOR LEASE" sign texture (bright yellow with slate ink outline), cached once. */
function getForLeaseTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cached = leaseTextureCache.get("lease");
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 288;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const x = 8;
  const y = 8;
  const w = 272;
  const h = 80;
  const r = 20;
  const roundRect = () => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };
  // Hanging chain pegs
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(56, 88, 10, 20);
  ctx.fillRect(222, 88, 10, 20);
  // Drop shadow
  ctx.save();
  ctx.translate(0, 5);
  ctx.fillStyle = "rgba(15,23,42,0.35)";
  roundRect();
  ctx.fill();
  ctx.restore();
  // Body
  ctx.fillStyle = "#facc15";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 8;
  roundRect();
  ctx.fill();
  ctx.stroke();
  // Diagonal hazard stripe accents on the ends
  ctx.save();
  roundRect();
  ctx.clip();
  ctx.fillStyle = "#334155";
  for (const sx of [x - 6, x + w - 26]) {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(sx + i * 12, y + h);
      ctx.lineTo(sx + i * 12 + 6, y + h);
      ctx.lineTo(sx + i * 12 + 26, y);
      ctx.lineTo(sx + i * 12 + 20, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = "#1e293b";
  ctx.font = "900 44px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FOR LEASE", x + w / 2, y + h / 2 + 3);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  leaseTextureCache.set("lease", tex);
  return tex;
}

interface RoomStatusAccentsProps {
  w: number;
  d: number;
  wallH: number;
  isFlat: boolean;
  isHelipad: boolean;
  vacant: boolean;
  /** Lease storefront types render a frosted FOR LEASE panel instead of a roll-down shutter */
  storefront?: boolean;
  rentTier: RentTier | undefined;
  /** extra vertical offset so badges stack above FIRE!/DIRTY/? bubbles */
  stackOffset: number;
  phase: number;
}

const RoomStatusAccents = React.memo(function RoomStatusAccents({
  w,
  d,
  wallH,
  isFlat,
  isHelipad,
  vacant,
  storefront = false,
  rentTier,
  stackOffset,
  phase,
}: RoomStatusAccentsProps) {
  const leaseRef = useRef<THREE.Sprite | null>(null);
  const tierRef = useRef<THREE.Sprite | null>(null);
  const leaseTex = useMemo(() => (vacant ? getForLeaseTexture() : null), [vacant]);
  const tierTex = useMemo(() => {
    if (vacant) return null;
    if (rentTier === "high") return getBadgeTexture("$$", "#f59e0b", "#ffffff", "#fef08a");
    if (rentTier === "low") return getBadgeTexture("$", "#10b981", "#ffffff", "#d1fae5");
    return null;
  }, [vacant, rentTier]);

  const badgeBaseY = (isHelipad ? 1.9 : isFlat ? 1.2 : wallH + 1.0) + stackOffset;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    if (leaseRef.current) {
      leaseRef.current.position.y = badgeBaseY + Math.sin(t * 2.2) * 0.12;
      const s = 1 + Math.sin(t * 3.1) * 0.035;
      leaseRef.current.scale.set(2.05 * s, 0.8 * s, 1);
      leaseRef.current.material.rotation = Math.sin(t * 1.7) * 0.05;
    }
    if (tierRef.current) {
      tierRef.current.position.y = badgeBaseY - 0.2 + Math.sin(t * 2.6) * 0.1;
    }
  });

  if (!vacant && !tierTex) return null;

  const trimMat = rentTier === "high" ? GOLD_TRIM_MAT : EMERALD_TRIM_MAT;
  const trimY = 0.15;
  const trimT = 0.07;
  const shutterH = Math.max(0.6, wallH * 0.82);
  const shutterW = Math.max(0.6, w - 0.3);
  const shutterZ = d / 2 - 0.06;
  const slatGap = shutterH / SHUTTER_SLAT_COUNT;

  return (
    <group>
      {vacant && (
        <group>
          {/* Dimmed, lights-off interior wash */}
          <mesh
            geometry={UNIT_PLANE_GEOM}
            material={VACANT_DIM_MAT}
            position={[0, isFlat ? 0.17 : 0.155, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[w - 0.14, d - 0.14, 1]}
          />
          {/* Closed slate roll-down shutter across the camera-facing (south) facade */}
          {!isFlat && !isHelipad && !storefront && (
            <group position={[0, 0.12, shutterZ]}>
              {/* Shutter header box */}
              <mesh
                geometry={UNIT_BOX_GEOM}
                material={SHUTTER_FRAME_MAT}
                position={[0, shutterH + 0.06, 0]}
                scale={[shutterW + 0.16, 0.16, 0.18]}
              >
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {/* Side guide rails */}
              {[-1, 1].map((side) => (
                <mesh
                  key={`rail-${side}`}
                  geometry={UNIT_BOX_GEOM}
                  material={SHUTTER_FRAME_MAT}
                  position={[side * (shutterW / 2 + 0.04), shutterH / 2, 0]}
                  scale={[0.08, shutterH, 0.12]}
                />
              ))}
              {/* Horizontal slats with crisp gaps */}
              {Array.from({ length: SHUTTER_SLAT_COUNT }, (_, i) => (
                <mesh
                  key={`slat-${i}`}
                  geometry={UNIT_BOX_GEOM}
                  material={SHUTTER_SLAT_MAT}
                  position={[0, slatGap * (i + 0.5), 0]}
                  scale={[shutterW, slatGap * 0.78, 0.06]}
                />
              ))}
            </group>
          )}
          {leaseTex && (
            <sprite ref={leaseRef} position={[0, badgeBaseY, 0]} scale={[2.05, 0.8, 1]} renderOrder={5}>
              <spriteMaterial map={leaseTex} transparent depthTest={false} />
            </sprite>
          )}
        </group>
      )}

      {!vacant && tierTex && (
        <group>
          {/* Thin gold (premium) / emerald (bargain) floor trim around the room edge */}
          {[
            [0, -d / 2 + 0.1, w - 0.16, trimT],
            [0, d / 2 - 0.1, w - 0.16, trimT],
            [-w / 2 + 0.1, 0, trimT, d - 0.16],
            [w / 2 - 0.1, 0, trimT, d - 0.16],
          ].map(([x, z, sx, sz], i) => (
            <mesh
              key={`trim-${i}`}
              geometry={UNIT_BOX_GEOM}
              material={trimMat}
              position={[x, trimY, z]}
              scale={[sx, 0.05, sz]}
            />
          ))}
          <sprite
            ref={tierRef}
            position={[w / 2 - 0.45, badgeBaseY - 0.2, d / 2 - 0.45]}
            scale={rentTier === "high" ? [0.78, 0.36, 1] : [0.62, 0.3, 1]}
          >
            <spriteMaterial map={tierTex} transparent depthTest={false} />
          </sprite>
        </group>
      )}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Living rooms: staggered per-room light schedules, window dressing, construction pop-in,
// vacancy storefronts, move-in / thriving life stages, seasonal bloom & floor wear.
// Everything here uses module-level shared geometries & materials (zero per-room clones).
// ---------------------------------------------------------------------------

/** Deterministic 0..1 hash of a room id + salt (FNV-1a) for organic per-room schedules. */
export function hashRoomUnit(id: string, salt: number): number {
  let h = 2166136261 ^ Math.imul(salt + 1, 0x9e3779b1);
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

type RoomLightMode = "tv" | "overtime" | null;

interface RoomLightSchedule {
  glow: number;
  sleeping: boolean;
  forceLit: boolean;
  mode: RoomLightMode;
  curtains: boolean;
  blinds: boolean;
}

/** Day-minute helper that treats post-midnight minutes as "late evening" (e.g. 00:30 -> 1470). */
const lateMinute = (m: number) => (m < 420 ? m + 1440 : m);

/**
 * Per-room hashed light schedule:
 *  - dusk warm-up staggered 17:35–18:35,
 *  - hotels go dark 22:15–00:45 (~6% night owls keep a cool TV glow until 02:00),
 *  - offices wind down 18:00–19:30 (~15% overtime/cleaner glow until 21:00),
 *  - curtains close on sleeping hotel rooms; blinds lower on heatwave office middays.
 */
function getRoomLightSchedule(
  room: RoomInstance,
  dayMinute: number,
  globalGlow: number,
  weather: WeatherType | undefined,
): RoomLightSchedule {
  const out: RoomLightSchedule = {
    glow: globalGlow,
    sleeping: false,
    forceLit: false,
    mode: null,
    curtains: false,
    blinds: false,
  };
  if (ROOM_DEFS[room.type].walkable) return out;

  // Staggered dusk warm-up: windows illuminate organically across the skyline.
  if (dayMinute >= 960 && dayMinute < 1290) {
    const duskAt = 1055 + hashRoomUnit(room.id, 1) * 60; // 17:35 .. 18:35
    if (dayMinute < duskAt) out.glow = 0;
    else out.glow = Math.max(globalGlow, Math.round((0.3 + hashRoomUnit(room.id, 2) * 0.2) * 10) / 10);
  }

  const isHotel = room.type === "hotel" || room.type === "hotel_single";
  if (isHotel) {
    const late = lateMinute(dayMinute);
    const nightOwl = hashRoomUnit(room.id, 3) < 0.06;
    const sleepAt = 1335 + hashRoomUnit(room.id, 4) * 150; // 22:15 .. 00:45
    const asleep = late >= sleepAt && late < 1860; // until 07:00
    if (asleep) {
      out.sleeping = true;
      out.curtains = !room.vacant;
      if (nightOwl && !room.vacant && late < 1560) out.mode = "tv"; // until 02:00
    }
  } else if (room.type === "commercial" && !room.vacant) {
    const late = lateMinute(dayMinute);
    // Lamps stay on through the late afternoon so the after-work exodus doesn't black out offices early
    if (late >= 990 && late < 1860) {
      const windDown = 1080 + hashRoomUnit(room.id, 5) * 90; // 18:00 .. 19:30
      const overtime = hashRoomUnit(room.id, 6) < 0.15;
      if (late < windDown) {
        out.forceLit = true;
      } else if (overtime && late < 1260) {
        out.forceLit = true; // late overtime / cleaner warm glow until 21:00
        out.mode = "overtime";
      } else {
        out.sleeping = true;
      }
    }
    if (weather === "heatwave" && dayMinute >= 660 && dayMinute < 930) out.blinds = true;
  }
  return out;
}

/** Elapsed ms since a build timestamp (supports Date.now() or performance.now() epochs). */
function msSinceBuilt(builtAtTime: number | undefined): number {
  if (builtAtTime === undefined) return Infinity;
  const now = builtAtTime > 1e12 ? Date.now() : typeof performance !== "undefined" ? performance.now() : Date.now();
  return now - builtAtTime;
}
const CONSTRUCTION_MS = 2200;

function elasticOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return Math.pow(2, -10 * t) * Math.sin(((t * 10 - 0.75) * (2 * Math.PI)) / 3) + 1;
}

// Shared materials ------------------------------------------------------------
function sharedMat<T extends THREE.Material>(m: T): T {
  m.userData.shared = true;
  return m;
}
const SCAFFOLD_MATS: THREE.MeshStandardMaterial[] = Array.from({ length: 11 }, (_, i) =>
  sharedMat(
    new THREE.MeshStandardMaterial({
      color: "#facc15",
      emissive: "#b45309",
      emissiveIntensity: 0.35,
      metalness: 0.4,
      roughness: 0.4,
      transparent: true,
      opacity: i / 10,
      depthWrite: i === 10,
    }),
  ),
);
const CURTAIN_COLORS = ["#f5e6d3", "#e9d5ff", "#fde68a", "#cbd5e1"] as const;
const BLIND_SLAT_MAT = sharedMat(
  new THREE.MeshStandardMaterial({ color: "#f1f5f9", roughness: 0.55, transparent: true, opacity: 0.82 }),
);
const TV_GLOW_MAT = sharedMat(
  new THREE.MeshBasicMaterial({
    color: "#60a5fa",
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }),
);
const OVERTIME_WASH_MAT = sharedMat(
  new THREE.MeshBasicMaterial({ color: "#fde68a", transparent: true, opacity: 0.2, depthWrite: false }),
);
const FROSTED_GLASS_MAT = sharedMat(
  new THREE.MeshStandardMaterial({
    color: "#e2e8f0",
    transparent: true,
    opacity: 0.55,
    roughness: 0.15,
    metalness: 0.05,
    depthWrite: false,
  }),
);
let leasePanelMat: THREE.MeshBasicMaterial | null = null;
function getLeasePanelMat(): THREE.MeshBasicMaterial | null {
  if (leasePanelMat) return leasePanelMat;
  const tex = getForLeaseTexture();
  if (!tex) return null;
  leasePanelMat = sharedMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  return leasePanelMat;
}
const WORK_LIGHT_POOL_MAT = sharedMat(
  new THREE.MeshBasicMaterial({ color: "#fbbf24", transparent: true, opacity: 0.16, depthWrite: false }),
);
const WEAR_DECAL_MAT = sharedMat(
  new THREE.MeshBasicMaterial({
    color: "#3f3a33",
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  }),
);
const FESTIVE_BULB_MATS = ["#f87171", "#fde047", "#4ade80", "#60a5fa"].map((c) =>
  sharedMat(new THREE.MeshBasicMaterial({ color: c, toneMapped: false })),
);
const FESTIVE_BASE = FESTIVE_BULB_MATS.map((m) => m.color.clone());
const SCREEN_PULSE_MAT = sharedMat(new THREE.MeshBasicMaterial({ color: "#38bdf8", toneMapped: false }));
const SCREEN_BAND_MAT = sharedMat(
  new THREE.MeshBasicMaterial({ color: "#f8fafc", transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }),
);
const _screenA = new THREE.Color("#1d4ed8");
const _screenB = new THREE.Color("#22d3ee");
const SMALL_SPHERE_GEOM = new THREE.SphereGeometry(0.5, 6, 5);

/** Ticks shared living materials once per rendered frame (frame-stamp guarded). */
let livingTick = -1;
let windAmp = 1;
let windFreq = 1;
function tickLivingShared(t: number) {
  if (t === livingTick) return;
  livingTick = t;
  const rainy = useGameStore.getState().metrics.weather === "rainy";
  windAmp += ((rainy ? 2.6 : 1) - windAmp) * 0.03;
  windFreq += ((rainy ? 1.8 : 1) - windFreq) * 0.03;
  TV_GLOW_MAT.opacity = 0.26 + 0.14 * Math.sin(t * 11) * Math.sin(t * 4.3) + 0.08 * Math.sin(t * 23);
  OVERTIME_WASH_MAT.opacity = 0.18 + 0.03 * Math.sin(t * 0.9);
  WORK_LIGHT_POOL_MAT.opacity = 0.13 + 0.03 * Math.sin(t * 1.3);
  for (let i = 0; i < FESTIVE_BULB_MATS.length; i++) {
    const k = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.7));
    FESTIVE_BULB_MATS[i].color.copy(FESTIVE_BASE[i]).multiplyScalar(k);
  }
  SCREEN_PULSE_MAT.color.copy(_screenA).lerp(_screenB, 0.5 + 0.5 * Math.sin(t * 1.6));
  SCREEN_BAND_MAT.opacity = 0.18 + 0.2 * (0.5 + 0.5 * Math.sin(t * 5.2));
}

/** Gentle wind sway wrapper (stronger & faster in rain). Pure ref rotation writes. */
function SwayGroup({
  phase,
  amp = 0.045,
  position,
  children,
}: {
  phase: number;
  amp?: number;
  position?: V3;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group | null>(null);
  const accum = useRef(phase);
  useFrame(({ clock }, delta) => {
    tickLivingShared(clock.getElapsedTime());
    const g = ref.current;
    if (!g) return;
    accum.current += Math.min(delta, 0.1) * windFreq;
    const t = accum.current;
    g.rotation.z = (Math.sin(t * 1.3) * 0.7 + Math.sin(t * 2.9) * 0.3) * amp * windAmp;
    g.rotation.x = Math.sin(t * 1.05 + 1.3) * amp * 0.55 * windAmp;
  });
  return (
    <group ref={ref} position={position}>
      {children}
    </group>
  );
}

/** Ticks shared living materials even where no SwayGroup is mounted. */
function LivingTicker() {
  useFrame(({ clock }) => tickLivingShared(clock.getElapsedTime()));
  return null;
}

/** 2.2 s golden temporary scaffold that fades out (quantised shared opacity mats, zero clones). */
const ConstructionScaffold = React.memo(function ConstructionScaffold({
  w,
  d,
  h,
  builtAtTime,
}: {
  w: number;
  d: number;
  h: number;
  builtAtTime: number;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const age = msSinceBuilt(builtAtTime);
    if (age >= CONSTRUCTION_MS) {
      if (g.visible) g.visible = false;
      return;
    }
    const k = Math.max(0, age / CONSTRUCTION_MS);
    const mat = SCAFFOLD_MATS[Math.max(0, Math.min(10, Math.round((1 - k * k) * 10)))];
    // Compare per mesh so a parent re-render (which resets JSX material) is corrected next frame
    for (const m of meshes.current) if (m && m.material !== mat) m.material = mat;
  });
  const hx = w / 2 - 0.04;
  const hz = d / 2 - 0.04;
  const posts: V3[] = [
    [-hx, h / 2, -hz],
    [hx, h / 2, -hz],
    [-hx, h / 2, hz],
    [hx, h / 2, hz],
  ];
  const beams: Array<{ p: V3; s: V3 }> = [];
  for (const y of [h * 0.5, h]) {
    beams.push({ p: [0, y, -hz], s: [w - 0.08, 0.05, 0.05] });
    beams.push({ p: [0, y, hz], s: [w - 0.08, 0.05, 0.05] });
    beams.push({ p: [-hx, y, 0], s: [0.05, 0.05, d - 0.08] });
    beams.push({ p: [hx, y, 0], s: [0.05, 0.05, d - 0.08] });
  }
  let i = 0;
  const reg = (el: THREE.Mesh | null, n: number) => {
    meshes.current[n] = el;
  };
  return (
    <group ref={groupRef}>
      {posts.map((p) => {
        const n = i++;
        return (
          <mesh
            key={`sp-${n}`}
            ref={(el) => reg(el, n)}
            geometry={UNIT_BOX_GEOM}
            material={SCAFFOLD_MATS[10]}
            position={p}
            scale={[0.06, h, 0.06]}
            raycast={() => null}
          />
        );
      })}
      {beams.map((b) => {
        const n = i++;
        return (
          <mesh
            key={`sb-${n}`}
            ref={(el) => reg(el, n)}
            geometry={UNIT_BOX_GEOM}
            material={SCAFFOLD_MATS[10]}
            position={b.p}
            scale={b.s}
            raycast={() => null}
          />
        );
      })}
    </group>
  );
});

/**
 * Hotel curtains (two fabric panels drawing closed) or heatwave office blinds (semi-lowered slats)
 * on one exterior window bay. Local frame: bay runs along X (`alongX`) or Z, sill at y = 0.
 */
const WindowDressing = React.memo(function WindowDressing({
  kind,
  len,
  h,
  alongX,
  colorIdx,
}: {
  kind: "curtains" | "blinds";
  len: number;
  h: number;
  alongX: boolean;
  colorIdx: number;
}) {
  const leftRef = useRef<THREE.Group | null>(null);
  const rightRef = useRef<THREE.Group | null>(null);
  const blindRef = useRef<THREE.Group | null>(null);
  const prog = useRef(0);
  useFrame((_, delta) => {
    if (prog.current < 1) prog.current = Math.min(1, prog.current + Math.min(delta, 0.1) * 0.6);
    const e = 1 - Math.pow(1 - prog.current, 3);
    // Cheap guarded writes: settle once, and re-apply if a re-render reset the JSX scale
    if (kind === "curtains") {
      const sc = 0.14 + e * 0.86;
      if (leftRef.current && leftRef.current.scale.x !== sc) leftRef.current.scale.x = sc;
      if (rightRef.current && rightRef.current.scale.x !== sc) rightRef.current.scale.x = sc;
    } else if (blindRef.current) {
      const sy = 0.08 + e * 0.92;
      if (blindRef.current.scale.y !== sy) blindRef.current.scale.y = sy;
    }
  });
  const inner = len - 0.2;
  const sillH = 0.42;
  const paneH = Math.max(0.3, h - sillH - 0.08);
  const topY = sillH + paneH;
  const rotY = alongX ? 0 : Math.PI / 2;
  if (kind === "curtains") {
    const mat = getToonMaterial(CURTAIN_COLORS[colorIdx % CURTAIN_COLORS.length]);
    const half = inner / 2;
    return (
      <group rotation={[0, rotY, 0]}>
        {/* Panels pivot at the bay ends and draw toward the centre */}
        <group ref={leftRef} position={[-inner / 2, 0, 0]} scale={[0.14, 1, 1]}>
          <mesh geometry={UNIT_BOX_GEOM} material={mat} position={[half / 2, sillH + paneH / 2, 0]} scale={[half, paneH, 0.025]} raycast={() => null} />
        </group>
        <group ref={rightRef} position={[inner / 2, 0, 0]} scale={[0.14, 1, 1]}>
          <mesh geometry={UNIT_BOX_GEOM} material={mat} position={[-half / 2, sillH + paneH / 2, 0]} scale={[half, paneH, 0.025]} raycast={() => null} />
        </group>
        <mesh geometry={UNIT_BOX_GEOM} material={CHAMPAGNE_MAT} position={[0, topY + 0.02, 0]} scale={[inner + 0.06, 0.03, 0.03]} raycast={() => null} />
      </group>
    );
  }
  const slats = 6;
  const coverH = paneH * 0.55;
  return (
    <group rotation={[0, rotY, 0]}>
      <mesh geometry={UNIT_BOX_GEOM} material={CHAMPAGNE_MAT} position={[0, topY + 0.02, 0]} scale={[inner + 0.06, 0.05, 0.05]} raycast={() => null} />
      <group ref={blindRef} position={[0, topY, 0]} scale={[1, 0.08, 1]}>
        {Array.from({ length: slats }, (_, i) => (
          <mesh
            key={i}
            geometry={UNIT_BOX_GEOM}
            material={BLIND_SLAT_MAT}
            position={[0, -((i + 0.5) / slats) * coverH, 0]}
            rotation={[0.5, 0, 0]}
            scale={[inner, (coverH / slats) * 0.7, 0.02]}
            raycast={() => null}
          />
        ))}
      </group>
    </group>
  );
});

/** Soft flickering cool-blue TV glow for "night owl" hotel guests. */
function NightOwlTvGlow({ w, d }: { w: number; d: number }) {
  return (
    <group>
      <LivingTicker />
      <mesh geometry={UNIT_PLANE_GEOM} material={TV_GLOW_MAT} position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w * 0.7, d * 0.7, 1]} raycast={() => null} />
      <mesh geometry={UNIT_SPHERE_GEOM} material={TV_GLOW_MAT} position={[0, 0.7, -d * 0.2]} scale={[0.9, 0.6, 0.5]} raycast={() => null} />
    </group>
  );
}

/** Late overtime / cleaner warm glow wash + desk-lamp spot for offices after hours. */
function OvertimeGlow({ w, d, h }: { w: number; d: number; h: number }) {
  return (
    <group>
      <LivingTicker />
      <mesh geometry={UNIT_PLANE_GEOM} material={OVERTIME_WASH_MAT} position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w - 0.3, d - 0.3, 1]} raycast={() => null} />
      <mesh geometry={UNIT_BOX_GEOM} material={getGlowMat("#fffbeb", "#fbbf24", 1.2)} position={[w * 0.18, Math.min(h - 0.1, 1.9), -d * 0.12]} scale={[0.5, 0.05, 0.16]} raycast={() => null} />
    </group>
  );
}

/** Vacant shop/office: frosted "FOR LEASE" storefront panel + dim warm tripod work-light. */
const VacantStorefront = React.memo(function VacantStorefront({ w, d, h }: { w: number; d: number; h: number }) {
  const leaseMat = getLeasePanelMat();
  const panelW = Math.min(w - 0.5, 2.2);
  const panelH = Math.min(h * 0.55, 1.0);
  const z = d / 2 - 0.2;
  return (
    <group>
      <LivingTicker />
      {/* Frosted glazing across the storefront */}
      <mesh geometry={UNIT_BOX_GEOM} material={FROSTED_GLASS_MAT} position={[0, 0.12 + h * 0.42, z]} scale={[w - 0.3, h * 0.8, 0.03]} raycast={() => null} />
      {/* FOR LEASE signage panel */}
      {leaseMat && (
        <mesh geometry={UNIT_PLANE_GEOM} material={leaseMat} position={[0, 0.12 + h * 0.5, z + 0.03]} scale={[panelW, panelW * 0.39, 1]} raycast={() => null} />
      )}
      <mesh geometry={UNIT_BOX_GEOM} material={CHAMPAGNE_MAT} position={[0, 0.12 + h * 0.5 - panelH * 0.3, z + 0.02]} scale={[panelW + 0.06, 0.03, 0.03]} raycast={() => null} />
      {/* Dim warm work-light on a tripod */}
      <group position={[-w * 0.22, 0.12, -d * 0.1]}>
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((a, i) => (
          <mesh key={i} geometry={UNIT_CYL_GEOM} material={getToonMaterial("#334155")} position={[Math.sin(a) * 0.12, 0.3, Math.cos(a) * 0.12]} rotation={[Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35]} scale={[0.025, 0.62, 0.025]} raycast={() => null} />
        ))}
        <mesh geometry={UNIT_BOX_GEOM} material={getToonMaterial("#f59e0b")} position={[0, 0.66, 0]} scale={[0.22, 0.16, 0.12]} raycast={() => null} />
        <mesh geometry={UNIT_PLANE_GEOM} material={getGlowMat("#fef3c7", "#fbbf24", 0.9)} position={[0, 0.66, 0.065]} scale={[0.18, 0.12, 1]} raycast={() => null} />
        <mesh geometry={UNIT_CYL_GEOM} material={WORK_LIGHT_POOL_MAT} position={[0, 0.03, 0.55]} scale={[1.3, 0.005, 1.0]} raycast={() => null} />
      </group>
      {/* Folded step ladder & paint tin */}
      <group position={[w * 0.25, 0.12, -d * 0.18]}>
        <mesh geometry={UNIT_BOX_GEOM} material={getToonMaterial("#94a3b8")} position={[0, 0.4, 0]} rotation={[0.14, 0, 0]} scale={[0.3, 0.8, 0.04]} raycast={() => null} />
        <mesh geometry={UNIT_CYL_GEOM} material={getToonMaterial("#e2e8f0")} position={[0.3, 0.08, 0.1]} scale={[0.16, 0.16, 0.16]} raycast={() => null} />
      </group>
    </group>
  );
});

/** Day-1 tenants: neat cardboard move-in crates & a rolled rug tucked in the interior corner. */
const MoveInCrates = React.memo(function MoveInCrates({ w, d, variant }: { w: number; d: number; variant: number }) {
  const m = variant % 2 ? -1 : 1;
  const bx = (-w / 2 + 0.5) * m;
  const bz = -d / 2 + 0.45;
  const card = getToonMaterial("#c8a165");
  const cardDark = getToonMaterial("#a8814a");
  const tape = getToonMaterial("#e7d7b1");
  const crates: Array<{ p: V3; s: V3; r: number }> = [
    { p: [bx, 0.3, bz], s: [0.42, 0.36, 0.38], r: 0.1 },
    { p: [bx + 0.46 * m, 0.27, bz + 0.05], s: [0.36, 0.3, 0.34], r: -0.18 },
    { p: [bx + 0.06 * m, 0.64, bz + 0.02], s: [0.32, 0.28, 0.3], r: 0.32 },
  ];
  return (
    <group>
      {crates.map((c, i) => (
        <group key={i} position={c.p} rotation={[0, c.r, 0]}>
          <mesh geometry={UNIT_BOX_GEOM} material={i === 1 ? cardDark : card} scale={c.s} castShadow raycast={() => null} />
          <mesh geometry={UNIT_BOX_GEOM} material={tape} position={[0, c.s[1] / 2 + 0.003, 0]} scale={[0.07, 0.008, c.s[2] + 0.004]} raycast={() => null} />
        </group>
      ))}
      {/* Rolled rug */}
      <mesh
        geometry={UNIT_CYL_GEOM}
        material={getToonMaterial(["#b91c1c", "#1d4ed8", "#047857", "#7c3aed"][variant % 4])}
        position={[bx + 0.2 * m, 0.2, bz + 0.48]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[0.16, 0.9, 0.16]}
        raycast={() => null}
      />
    </group>
  );
});

/** Thriving tenants: lush potted accent plant (+ warm boutique neon strip on shops). */
const ThrivingAccent = React.memo(function ThrivingAccent({
  w,
  d,
  h,
  type,
  variant,
  glow,
  phase,
}: {
  w: number;
  d: number;
  h: number;
  type: RoomType;
  variant: number;
  glow: number;
  phase: number;
}) {
  const m = variant % 2 ? 1 : -1;
  const neon = ["#f472b6", "#f59e0b", "#a78bfa", "#2dd4bf"][variant % 4];
  return (
    <group>
      <group position={[(w / 2 - 0.42) * m, 0.12, -d / 2 + 0.42]}>
        <mesh geometry={UNIT_CYL_GEOM} material={getToonMaterial("#c2410c")} position={[0, 0.17, 0]} scale={[0.3, 0.34, 0.3]} castShadow raycast={() => null} />
        <SwayGroup phase={phase} amp={0.03} position={[0, 0.34, 0]}>
          <mesh geometry={UNIT_SPHERE_GEOM} material={getToonMaterial("#15803d")} position={[0, 0.3, 0]} scale={[0.52, 0.5, 0.52]} castShadow raycast={() => null} />
          <mesh geometry={UNIT_SPHERE_GEOM} material={getToonMaterial("#22c55e")} position={[0.08, 0.55, 0.06]} scale={[0.32, 0.32, 0.32]} raycast={() => null} />
          <mesh geometry={UNIT_CONE_GEOM} material={getToonMaterial("#16a34a")} position={[-0.12, 0.62, -0.05]} rotation={[0, 0, 0.4]} scale={[0.1, 0.42, 0.06]} raycast={() => null} />
        </SwayGroup>
      </group>
      {type !== "commercial" && (
        <mesh
          geometry={UNIT_BOX_GEOM}
          material={getGlowMat(neon, neon, 0.9 + glow * 1.2)}
          position={[0, Math.min(h - 0.12, 2.1), -d / 2 + 0.2]}
          scale={[Math.max(0.4, w * 0.6), 0.05, 0.04]}
          raycast={() => null}
        />
      )}
    </group>
  );
});

/** High-footfall scuffed floor wear (vanishes once cleaners sweep the floor below 25 litter). */
const FloorWearDecals = React.memo(function FloorWearDecals({ w, d, seed }: { w: number; d: number; seed: string }) {
  const marks = useMemo(() => {
    const out: Array<{ x: number; z: number; sx: number; sz: number; r: number }> = [];
    for (let i = 0; i < 5; i++) {
      out.push({
        x: (hashRoomUnit(seed, 20 + i) - 0.5) * (w - 0.5),
        z: (hashRoomUnit(seed, 40 + i) - 0.5) * (d - 0.5),
        sx: 0.25 + hashRoomUnit(seed, 60 + i) * 0.45,
        sz: 0.08 + hashRoomUnit(seed, 80 + i) * 0.12,
        r: hashRoomUnit(seed, 100 + i) * Math.PI,
      });
    }
    return out;
  }, [w, d, seed]);
  return (
    <group>
      {marks.map((mk, i) => (
        <mesh
          key={i}
          geometry={UNIT_PLANE_GEOM}
          material={WEAR_DECAL_MAT}
          position={[mk.x, 0.147, mk.z]}
          rotation={[-Math.PI / 2, 0, mk.r]}
          scale={[mk.sx, mk.sz, 1]}
          raycast={() => null}
        />
      ))}
    </group>
  );
});

/** Winter festive warm string lights: a gently drooping catenary of twinkling bulbs. */
function FestiveStringLights({ len, y, sag = 0.18, count = 9 }: { len: number; y: number; sag?: number; count?: number }) {
  return (
    <group>
      <LivingTicker />
      {Array.from({ length: count }, (_, i) => {
        const u = count === 1 ? 0.5 : i / (count - 1);
        const x = (u - 0.5) * len;
        const dy = -Math.sin(u * Math.PI) * sag;
        return (
          <mesh
            key={i}
            geometry={SMALL_SPHERE_GEOM}
            material={FESTIVE_BULB_MATS[i % FESTIVE_BULB_MATS.length]}
            position={[x, y + dy, 0]}
            scale={0.07}
            raycast={() => null}
          />
        );
      })}
    </group>
  );
}

/** Pulsing digital departures/info screen (shared ticked material). */
function PulsingDigitalScreen({ width, height, position, rotationY = 0 }: { width: number; height: number; position: V3; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <LivingTicker />
      <mesh geometry={UNIT_BOX_GEOM} material={getToonMaterial("#0f172a")} scale={[width + 0.08, height + 0.08, 0.06]} raycast={() => null} />
      <mesh geometry={UNIT_PLANE_GEOM} material={SCREEN_PULSE_MAT} position={[0, 0, 0.032]} scale={[width, height, 1]} raycast={() => null} />
      {[0.25, -0.05, -0.32].map((fy, i) => (
        <mesh key={i} geometry={UNIT_PLANE_GEOM} material={SCREEN_BAND_MAT} position={[-width * 0.08 * i, fy * height, 0.034]} scale={[width * (0.78 - i * 0.14), height * 0.1, 1]} raycast={() => null} />
      ))}
    </group>
  );
}

const RoomMesh = React.memo(function RoomMesh({
  room,
  isSelected,
  isActiveSlice,
  cutawayEnabled,
  overlayColor,
  overlayStrong = false,
  overlayLabel = null,
  overlayRadiant = false,
  rampFlip = false,
  isSleeping = false,
  forceLit = false,
  lightMode = null,
  windowDressing = null,
  lifeStage = null,
  worn = false,
  season = "summer",
  nightGlow: nightGlowIn,
  doorOffset,
  neighborMask,
  wallMask,
  exteriorMask,
  onSelect,
  onDemolish,
}: RoomMeshProps) {
  const disconnectTex = useMemo(
    () => getSpeechBubbleTexture("?", "#f59e0b", "#1e293b", "#ffffff"),
    [],
  );
  const fireBubbleTex = useMemo(
    () => (room.onFire ? getSpeechBubbleTexture("FIRE!", "#dc2626", "#fef08a", "#ffffff") : null),
    [room.onFire],
  );
  const dirtyBubbleTex = useMemo(
    () =>
      (room.type === "hotel" || room.type === "hotel_single") &&
      room.cleanliness === "dirty"
        ? getSpeechBubbleTexture("DIRTY", "#f59e0b", "#1e293b", "#ffffff")
        : null,
    [room.type, room.cleanliness],
  );
  const pestBubbleTex = useMemo(
    () =>
      (room.type === "hotel" || room.type === "hotel_single") &&
      room.cleanliness === "infested"
        ? getSpeechBubbleTexture("PESTS!", "#dc2626", "#bbf7d0", "#ffffff")
        : null,
    [room.type, room.cleanliness],
  );
  const metroSignTex = useMemo(
    () =>
      room.type === "metro"
        ? getBadgeTexture("METRO", "#1d4ed8", "#ffffff", "#93c5fd")
        : null,
    [room.type],
  );
  const overlayLabelTex = useMemo(
    () => (overlayLabel && overlayColor ? getBadgeTexture(overlayLabel, overlayColor, "#ffffff", "#0f172a") : null),
    [overlayLabel, overlayColor],
  );
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const interiorRef = useRef<THREE.Group | null>(null);
  const selectMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const warnRef = useRef<THREE.Sprite | null>(null);

  // Refs for animated facility parts (security beacon, cinema screen, helicopter rotors, metro train, ECG, fire, pests)
  const securityBeaconRef = useRef<THREE.Group | null>(null);
  const cinemaScreenMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const heliGroupRef = useRef<THREE.Group | null>(null);
  const mainRotorRef = useRef<THREE.Group | null>(null);
  const tailRotorRef = useRef<THREE.Group | null>(null);
  const padLightMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const ecgMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const metroTrainRef = useRef<THREE.Group | null>(null);
  const metroTrainXRef = useRef<number>(-1.8);
  const cathedralBellRef = useRef<THREE.Group | null>(null);
  const fireOuterRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fireInnerRefs = useRef<Array<THREE.Mesh | null>>([]);
  const smokePuffRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fireBubbleRef = useRef<THREE.Sprite | null>(null);
  const cleanBubbleRef = useRef<THREE.Sprite | null>(null);
  const pestRefs = useRef<Array<THREE.Mesh | null>>([]);

  const w = room.width * TILE_SIZE;
  const d = room.depth * TILE_SIZE;
  const centerX = colToWorldX(room.col + (room.width - 1) / 2);
  const centerZ = rowToWorldZ(room.row + (room.depth - 1) / 2);
  const baseY = floorToWorldY(room.floor);

  const isOpenTile =
    room.type === "door" ||
    room.type === "garden" ||
    room.type === "road" ||
    room.type === "car_ramp" ||
    room.type === "carpark" ||
    room.type === "atrium" ||
    room.type === "stage";
  const isFlat = room.type === "corridor" || room.type === "lobby" || isOpenTile;
  const isHelipad = room.type === "helipad";
  const isDouble = (room.heightFloors ?? 1) >= 2;

  // Lights & TV OFF for unleased (vacant), currently empty tenant rooms, or sleeping hotel rooms at night.
  // Per-room hashed schedules (staggered dusk, hotel bedtimes, office wind-down) feed isSleeping/forceLit.
  const lightsOff =
    (DARKENABLE_TYPES.has(room.type) &&
      (Boolean(room.vacant) || (room.occupants === 0 && !forceLit))) ||
    isSleeping;
  const isLeaseType = room.type === "mall" || room.type === "foodcourt" || room.type === "commercial";
  const rootRef = useRef<THREE.Group | null>(null);
  const shade = !lightsOff ? 1 : room.vacant ? VACANT_SHADE : UNUSED_SHADE;
  const nightGlow = lightsOff ? 0 : nightGlowIn;
  useLightsOff(
    interiorRef,
    lightsOff,
    `${room.type}|${room.variant}|${room.facing}|${isActiveSlice}|${cutawayEnabled}|${nightGlowIn}|${room.cleanliness}`,
  );

  // Low diorama cutaway walls when viewing active slice so bird's-eye interior is unobstructed;
  // 3×2×2 double-height halls rise a full 2 floors in tower & cutaway views.
  // Full-tower ground floor uses full-height walls so the podium does not read as a glass box.
  const opaquePodium = room.floor === 0 && !cutawayEnabled;
  const wallH = isHelipad
    ? 0.45
    : isDouble
      ? isActiveSlice
        ? FLOOR_HEIGHT * 1.1
        : FLOOR_HEIGHT * 2 - 0.16
      : isActiveSlice
        ? FLOOR_HEIGHT * 0.56
        : opaquePodium
          ? FLOOR_HEIGHT - 0.05
          : cutawayEnabled
            ? FLOOR_HEIGHT * 0.88
            : FLOOR_HEIGHT * 0.78;
  const backWallH = isActiveSlice ? (isDouble ? FLOOR_HEIGHT * 1.45 : FLOOR_HEIGHT * 0.72) : wallH;
  // Front (doorway) partitions stay one storey tall so double-height interiors remain visible
  const frontWallH = opaquePodium
    ? wallH * 0.96
    : (isDouble ? Math.min(wallH, FLOOR_HEIGHT * 0.9) : wallH) * 0.84;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);

    // Construction pop-in: elastic Y-scale rise 0.08 -> 1.0 over 2.2 s after placement
    const root = rootRef.current;
    if (root) {
      if (room.builtAtTime !== undefined) {
        const age = msSinceBuilt(room.builtAtTime);
        if (age < CONSTRUCTION_MS) {
          root.scale.y = 0.08 + 0.92 * elasticOut(Math.max(0, age) / CONSTRUCTION_MS);
        } else if (root.scale.y !== 1) {
          root.scale.y = 1;
        }
      } else if (root.scale.y !== 1) {
        root.scale.y = 1;
      }
    }

    if (selectMatRef.current && isSelected) {
      selectMatRef.current.opacity = 0.55 + Math.sin(t * 6) * 0.25;
    }
    if (warnRef.current && !room.connected) {
      warnRef.current.position.y = (isHelipad ? 1.9 : wallH + 0.85) + Math.sin(t * 4.5) * 0.14;
    }
    if (room.type === "security" && securityBeaconRef.current) {
      securityBeaconRef.current.rotation.y += dt * 5.2;
    }
    if (room.type === "medical" && ecgMatRef.current && lightsOff) {
      ecgMatRef.current.emissiveIntensity = 0;
    } else if (room.type === "medical" && ecgMatRef.current) {
      // Rhythmic ECG heart-rate monitor pulse
      const beat = Math.pow(Math.max(0, Math.sin(t * 4.6)), 6);
      ecgMatRef.current.emissiveIntensity = 0.65 + nightGlow * 0.45 + beat * 0.9;
    }
    if (room.type === "metro" && metroTrainRef.current) {
      const timer = room.metroTrainTimer ?? 0;
      const travelSpan = Math.max(1.55, Math.max(w, d) * 0.24);
      if (timer > 0) {
        metroTrainRef.current.visible = true;
        // Glide smoothly into platform center when arriving, hold docked at PSDs, then accelerate smoothly out during final 1.4s
        const targetX = timer < 1.4 ? travelSpan : 0;
        const speed = timer < 1.4 ? 2.6 : 3.6;
        metroTrainXRef.current += (targetX - metroTrainXRef.current) * Math.min(1, dt * speed);
        metroTrainRef.current.position.x = metroTrainXRef.current;
        const normOffset = Math.min(1, Math.abs(metroTrainXRef.current) / travelSpan);
        const edgeFade = Math.max(0.28, 1 - normOffset * 0.62);
        metroTrainRef.current.scale.set(edgeFade, 1, 1);
      } else {
        metroTrainRef.current.visible = false;
        metroTrainXRef.current = -travelSpan;
      }
    }
    if (room.type === "cathedral" && cathedralBellRef.current) {
      // Gentle ceremonial swing of the golden sanctuary bell
      cathedralBellRef.current.rotation.z = Math.sin(t * 2.4) * (room.occupants > 0 ? 0.26 : 0.08);
    }
    if (room.type === "cinema" && cinemaScreenMatRef.current && lightsOff) {
      cinemaScreenMatRef.current.emissiveIntensity = 0;
      cinemaScreenMatRef.current.color.set("#1e293b");
    } else if (room.type === "cinema" && cinemaScreenMatRef.current) {
      // Colorful animated movie-screen projection glow
      const hue = (t * 0.12 + room.variant * 0.25) % 1;
      cinemaScreenMatRef.current.emissive.setHSL(hue, 0.85, 0.58);
      cinemaScreenMatRef.current.color.setHSL(hue, 0.65, 0.78);
      cinemaScreenMatRef.current.emissiveIntensity =
        0.75 + nightGlow * 0.55 + Math.sin(t * 5.5) * 0.18;
    }
    if (room.type === "helipad") {
      const spinSpeed = room.occupants > 0 ? 15.0 : 8.5;
      if (mainRotorRef.current) {
        mainRotorRef.current.rotation.y += dt * spinSpeed;
      }
      if (tailRotorRef.current) {
        tailRotorRef.current.rotation.x += dt * (spinSpeed * 1.6);
      }
      if (heliGroupRef.current) {
        const hover = room.occupants > 0 ? 0.24 + Math.sin(t * 3.2) * 0.08 : 0.03 * Math.sin(t * 2.2);
        heliGroupRef.current.position.y = 0.34 + Math.max(0, hover);
      }
      const blink = Math.sin(t * 5.0) > 0 ? 1.55 : 0.25;
      for (const mat of padLightMatsRef.current) {
        if (mat) mat.emissiveIntensity = blink;
      }
    }

    // Lively animated 3D Fire Emergency flames, rising smoke & pulsing FIRE! bubble
    if (room.onFire) {
      for (let i = 0; i < FIRE_SPOTS.length; i++) {
        const phase = FIRE_SPOTS[i][2];
        const outer = fireOuterRefs.current[i];
        if (outer) {
          const sy = 0.82 + Math.sin(t * 14 + phase) * 0.34 + Math.cos(t * 21 + phase) * 0.12;
          const sx = 0.92 + Math.cos(t * 12 + phase) * 0.16;
          outer.scale.set(sx, Math.max(0.45, sy), sx);
          outer.rotation.y = t * 2.2 + phase;
          outer.rotation.z = Math.sin(t * 11 + phase) * 0.14;
        }
        const inner = fireInnerRefs.current[i];
        if (inner) {
          const is = 0.75 + Math.sin(t * 18 + phase + 1.2) * 0.3;
          inner.scale.set(is, is * 1.35, is);
          inner.rotation.y = -t * 3.4 + phase;
        }
      }
      for (let i = 0; i < 3; i++) {
        const puff = smokePuffRefs.current[i];
        if (puff) {
          const cycle = (t * 0.75 + i * 0.333) % 1;
          puff.position.set(
            Math.sin(t * 2.1 + i * 2.2) * 0.45,
            0.95 + cycle * 2.1,
            Math.cos(t * 1.8 + i * 2.2) * 0.35,
          );
          const ps = (0.5 + cycle * 1.15) * (1 - Math.max(0, (cycle - 0.7) / 0.3) * 0.6);
          puff.scale.setScalar(Math.max(0.15, ps));
          puff.rotation.y = t * 1.2 + i;
        }
      }
      if (fireBubbleRef.current) {
        const pulse = 1 + Math.sin(t * 8.5) * 0.1;
        fireBubbleRef.current.position.y = (isHelipad ? 2.25 : wallH + 1.25) + Math.sin(t * 6.0) * 0.14;
        fireBubbleRef.current.scale.set(1.58 * pulse, 0.92 * pulse, 1);
      }
    }

    // Hotel cleanliness bubble & buzzing infested pest particles
    if (
      (room.type === "hotel" || room.type === "hotel_single") &&
      (room.cleanliness === "dirty" || room.cleanliness === "infested")
    ) {
      const isInfested = room.cleanliness === "infested";
      if (cleanBubbleRef.current) {
        const pulse = isInfested ? 1 + Math.sin(t * 7.5) * 0.12 : 1;
        cleanBubbleRef.current.position.y =
          wallH + (room.onFire ? 2.05 : 1.05) + Math.sin(t * 4.5) * 0.1;
        cleanBubbleRef.current.scale.set(1.36 * pulse, 0.78 * pulse, 1);
      }
      if (isInfested) {
        for (let i = 0; i < PEST_ORBITS.length; i++) {
          const bug = pestRefs.current[i];
          if (bug) {
            const o = PEST_ORBITS[i];
            const ang = t * o.speed + o.phase;
            bug.position.set(
              Math.cos(ang) * o.r,
              o.baseY + Math.sin(t * 9.5 + o.phase) * 0.16,
              Math.sin(ang * 1.3) * (o.r * 0.78),
            );
          }
        }
      }
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    downPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    const start = downPosRef.current;
    downPosRef.current = null;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;

    const tool = useGameStore.getState().activeTool;
    if (tool === "select") {
      e.stopPropagation();
      onSelect(room.id);
    } else if (tool === "demolish") {
      e.stopPropagation();
      onDemolish(room.floor, room.col, room.row);
    }
  };

  const def = ROOM_DEFS[room.type];
  // Interior furniture stays locked to the player's chosen rotation (room.facing)...
  const doorRotY = dirToRotationY(room.facing);
  const isEW = room.facing === "e" || room.facing === "w";
  // When rotated 90 deg, interior local dimensions swap neatly
  const innerW = isEW ? d : w;
  const innerD = isEW ? w : d;
  // ...while the architectural doorway is cut on the wall that actually meets the closest lobby/hall.
  const effectiveDoorSide: CardinalDir = room.doorSide ?? room.facing;
  const shellRotY = dirToRotationY(effectiveDoorSide);
  const shellIsEW = effectiveDoorSide === "e" || effectiveDoorSide === "w";
  const shellW = shellIsEW ? d : w;
  const shellD = shellIsEW ? w : d;
  const doorwayWidth = TILE_SIZE * 0.82;
  const leftPartitionWidth = Math.max(0.12, shellW / 2 + doorOffset - doorwayWidth / 2);
  const rightPartitionWidth = Math.max(0.12, shellW / 2 - doorOffset - doorwayWidth / 2);

  const mallTheme = MALL_VARIANTS[room.variant % MALL_VARIANTS.length];
  const officeTheme = COMMERCIAL_VARIANTS[room.variant % COMMERCIAL_VARIANTS.length];
  const resTheme = RESIDENTIAL_VARIANTS[room.variant % RESIDENTIAL_VARIANTS.length];

  const floorColor =
    room.type === "corridor"
      ? "#e3e8e5"
      : room.type === "lobby" || room.type === "door"
        ? "#d6c4a4"
        : room.type === "carpark"
          ? "#64748b"
          : room.type === "mall"
            ? mallTheme.wall
            : room.type === "foodcourt"
              ? "#ffedd5"
              : room.type === "commercial"
                ? "#f1f5f9"
                : room.type === "residential"
                  ? "#fef9c3"
                  : room.type === "toilet"
                    ? "#cffafe"
                    : room.type === "housekeeping"
                      ? "#fdf4ff"
                      : room.type === "security"
                        ? "#dbeafe"
                        : room.type === "hotel" || room.type === "hotel_single"
                          ? "#f5f3ff"
                          : room.type === "hotel_counter"
                            ? "#fef3c7"
                            : room.type === "gym"
                              ? "#334155"
                              : room.type === "pool"
                                ? "#e0f2fe"
                                : room.type === "conference"
                                  ? "#e0e7ff"
                                  : room.type === "hotel_restaurant"
                                    ? "#4c0519"
                                    : room.type === "medical"
                                      ? "#ecfdf5"
                                      : room.type === "cinema"
                                        ? "#3b0764"
                                        : room.type === "helipad"
                                          ? "#64748b"
                                          : room.type === "metro"
                                            ? "#334155"
                                            : room.type === "cathedral"
                                              ? "#fef3c7"
                                              : room.type === "museum"
                                                ? "#ede4d3"
                                                : "#e2e8f0";

  const backWallColor =
    room.type === "carpark"
      ? "#475569"
      : room.type === "mall"
        ? mallTheme.wall
        : room.type === "commercial"
          ? officeTheme.wall
          : room.type === "residential"
            ? resTheme.wall
            : room.type === "toilet"
              ? "#a5f3fc"
              : room.type === "housekeeping"
                ? "#f5d0fe"
                : room.type === "security"
                  ? "#bfdbfe"
                  : room.type === "hotel" || room.type === "hotel_single"
                    ? "#ede9fe"
                    : room.type === "hotel_counter"
                      ? "#fde68a"
                      : room.type === "gym"
                        ? "#fed7aa"
                        : room.type === "pool"
                          ? "#bae6fd"
                          : room.type === "conference"
                            ? "#c7d2fe"
                            : room.type === "hotel_restaurant"
                              ? "#881337"
                              : room.type === "medical"
                                ? "#f0fdfa"
                                : room.type === "cinema"
                                  ? "#881337"
                                  : room.type === "metro"
                                      ? "#1e293b"
                                      : room.type === "cathedral"
                                        ? "#fde68a"
                                        : room.type === "museum"
                                          ? "#f5efe6"
                                          : "#fed7aa";

  const sideWallColor =
    room.type === "carpark"
      ? "#64748b"
      : room.type === "commercial"
        ? officeTheme.wall
        : room.type === "toilet"
          ? "#e0f2fe"
          : room.type === "housekeeping"
            ? "#fae8ff"
            : room.type === "security"
              ? "#dbeafe"
              : room.type === "hotel" || room.type === "hotel_single"
                ? "#f3e8ff"
                : room.type === "hotel_counter"
                  ? "#fef9c3"
                  : room.type === "gym"
                    ? "#ffedd5"
                    : room.type === "pool"
                      ? "#e0f2fe"
                      : room.type === "conference"
                        ? "#eef2ff"
                        : room.type === "hotel_restaurant"
                          ? "#9f1239"
                          : room.type === "medical"
                  ? "#ffffff"
                  : room.type === "cinema"
                    ? "#4c0519"
                    : room.type === "metro"
                      ? "#475569"
                      : room.type === "cathedral"
                        ? "#fffbeb"
                        : room.type === "museum"
                          ? "#f5efe6"
                          : "#fff7ed";

  const styleIdx = ((room.variant % 4) + 4) % 4;
  const slabColor =
    room.type === "foodcourt"
      ? FOODCOURT_FLOOR[styleIdx]
      : room.type === "hotel_restaurant"
        ? RESTAURANT_FLOOR[styleIdx]
        : room.type === "residential"
          ? RESIDENTIAL_FLOOR[styleIdx]
          : room.type === "garden"
            ? "#65a30d"
            : room.type === "road"
              ? "#334155"
              : room.type === "car_ramp"
                ? "#475569"
                : room.type === "carpark"
                  ? "#475569"
                  : room.type === "ski"
                    ? "#e0f2fe"
                    : room.type === "arcade"
                      ? "#1e1b4b"
                      : room.type === "sport_center"
                        ? "#d97706"
                        : room.type === "kid_center"
                          ? "#fef08a"
                          : floorColor;

  // 4-bit neighbor flags for seamless corridor/lobby runners
  const hasN = (neighborMask & MASK_N) !== 0;
  const hasE = (neighborMask & MASK_E) !== 0;
  const hasS = (neighborMask & MASK_S) !== 0;
  const hasW = (neighborMask & MASK_W) !== 0;
  const neighborCount = (hasN ? 1 : 0) + (hasE ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0);

  // 4-bit enclosure wall flags for corridor/lobby edges bordering empty space
  const wallN = (wallMask & MASK_N) !== 0;
  const wallE = (wallMask & MASK_E) !== 0;
  const wallS = (wallMask & MASK_S) !== 0;
  const wallW = (wallMask & MASK_W) !== 0;
  const opaquePodiumHall = room.floor === 0 && !cutawayEnabled;
  const hallwayWallH = isActiveSlice
    ? FLOOR_HEIGHT * 0.46
    : opaquePodiumHall
      ? FLOOR_HEIGHT - 0.08
      : cutawayEnabled
        ? FLOOR_HEIGHT * 0.72
        : FLOOR_HEIGHT * 0.68;

  const runnerW = TILE_SIZE * 0.52;
  const runnerTrimW = runnerW + 0.16;
  const armLen = TILE_SIZE * 0.5;
  const armOffset = TILE_SIZE * 0.25;

  return (
    <group
      ref={rootRef}
      position={[centerX, baseY, centerZ]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Floor slab (skip on stairs, escalators & mall atrium voids so you see straight down to the floors below!) */}
      {room.type !== "stairs" && room.type !== "escalator" && room.type !== "atrium" && (
        <mesh
          position={[0, 0.06, 0]}
          receiveShadow
          castShadow={!isFlat}
          material={getSlabMaterial(room.type, shadeHex(room.type === "stage" ? "#1e1b4b" : slabColor, shade))}
        >
          <boxGeometry args={[isFlat ? w - 0.01 : w - 0.04, 0.12, isFlat ? d - 0.01 : d - 0.04]} />
        </mesh>
      )}

      {/* Auto-tiled Corridor: pale polished terrazzo with a teal terrazzo runner & slim brass inlay trims */}
      {room.type === "corridor" && (
        <group>
          {/* Outer deep petrol border trim under hub & connected arms */}
          <mesh position={[0, 0.124, 0]} receiveShadow material={CHAMPAGNE_MAT}>
            <boxGeometry args={[runnerTrimW, 0.016, runnerTrimW]} />
          </mesh>
          {/* Central vibrant turquoise walkway hub */}
          <mesh position={[0, 0.132, 0]} receiveShadow material={getTexturedSurfaceMaterial("#3a9399", "terrazzo")}>
            <boxGeometry args={[runnerW, 0.018, runnerW]} />
          </mesh>
          {/* Visible high-footfall scuff wear (vanishes when cleaners sweep the floor) */}
          {worn && <FloorWearDecals w={w} d={d} seed={room.id} />}

          {hasN && (
            <group>
              <mesh
                position={[0, 0.124, -armOffset]}
                receiveShadow
                material={CHAMPAGNE_MAT}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, -armOffset]}
                receiveShadow
                material={getTexturedSurfaceMaterial("#3a9399", "terrazzo")}
              >
                <boxGeometry args={[runnerW, 0.018, armLen]} />
              </mesh>
            </group>
          )}
          {hasS && (
            <group>
              <mesh
                position={[0, 0.124, armOffset]}
                receiveShadow
                material={CHAMPAGNE_MAT}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, armOffset]}
                receiveShadow
                material={getTexturedSurfaceMaterial("#3a9399", "terrazzo")}
              >
                <boxGeometry args={[runnerW, 0.018, armLen]} />
              </mesh>
            </group>
          )}
          {hasE && (
            <group>
              <mesh
                position={[armOffset, 0.124, 0]}
                receiveShadow
                material={CHAMPAGNE_MAT}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[armOffset, 0.132, 0]}
                receiveShadow
                material={getTexturedSurfaceMaterial("#3a9399", "terrazzo")}
              >
                <boxGeometry args={[armLen, 0.018, runnerW]} />
              </mesh>
            </group>
          )}
          {hasW && (
            <group>
              <mesh
                position={[-armOffset, 0.124, 0]}
                receiveShadow
                material={CHAMPAGNE_MAT}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[-armOffset, 0.132, 0]}
                receiveShadow
                material={getTexturedSurfaceMaterial("#3a9399", "terrazzo")}
              >
                <boxGeometry args={[armLen, 0.018, runnerW]} />
              </mesh>
            </group>
          )}

          {/* Golden plaza medallion at T-junctions & 4-way intersections, bright aqua dot otherwise */}
          {neighborCount >= 3 ? (
            <mesh
              position={[0, 0.143, 0]}
              rotation={[0, Math.PI / 4, 0]}
              material={CHAMPAGNE_MAT}
            >
              <boxGeometry args={[0.42, 0.012, 0.42]} />
            </mesh>
          ) : (
            <mesh position={[0, 0.142, 0]} material={getToonMaterial("#f3ece0")}>
              <boxGeometry args={[0.2, 0.01, 0.2]} />
            </mesh>
          )}
        </group>
      )}

      {/* Auto-tiled Lobby / Sky Lobby: warm travertine marble + plush cognac carpet runners & brass inlay */}
      {room.type === "lobby" && (
        <group>
          <mesh position={[0, 0.125, 0]} receiveShadow material={getTexturedSurfaceMaterial("#f1e4cc", "travertine")}>
            <boxGeometry args={[w - 0.12, 0.018, d - 0.12]} />
          </mesh>
          {/* Central rich gold-amber carpet hub */}
          <mesh position={[0, 0.134, 0]} receiveShadow material={getTexturedSurfaceMaterial("#b0703a", "carpet")}>
            <boxGeometry args={[runnerW * 1.05, 0.016, runnerW * 1.05]} />
          </mesh>
          {hasN && (
            <mesh position={[0, 0.134, -armOffset]} material={getTexturedSurfaceMaterial("#b0703a", "carpet")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasS && (
            <mesh position={[0, 0.134, armOffset]} material={getTexturedSurfaceMaterial("#b0703a", "carpet")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasE && (
            <mesh position={[armOffset, 0.134, 0]} material={getTexturedSurfaceMaterial("#b0703a", "carpet")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {hasW && (
            <mesh position={[-armOffset, 0.134, 0]} material={getTexturedSurfaceMaterial("#b0703a", "carpet")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {/* Golden diamond inlay */}
          <mesh
            position={[0, 0.144, 0]}
            rotation={[0, Math.PI / 4, 0]}
            material={CHAMPAGNE_MAT}
          >
            <boxGeometry args={[0.44, 0.012, 0.44]} />
          </mesh>

          {/* Visible high-footfall entrance wear (swept clean by cleaners) */}
          {worn && <FloorWearDecals w={w} d={d} seed={room.id} />}

          {/* Occasional corner potted palm tucked neatly out of runner lanes */}
          {room.variant === 0 && (
            <group position={[w * 0.36, 0.12, -d * 0.36]}>
              <mesh position={[0, 0.16, 0]} castShadow material={getTexturedSurfaceMaterial("#c9b48a", "travertine")}>
                <cylinderGeometry args={[0.15, 0.11, 0.32, 8]} />
              </mesh>
              <SwayGroup phase={room.col * 1.7 + room.row} amp={0.035} position={[0, 0.32, 0]}>
                <mesh position={[0, 0.12, 0]} castShadow material={getToonMaterial("#22c55e")}>
                  <dodecahedronGeometry args={[0.23, 0]} />
                </mesh>
              </SwayGroup>
            </group>
          )}
        </group>
      )}

      {/* Open-air tiles: lush Sky Garden, auto-tiled Car Road, sloped Car Ramp, Car Park bay, Mall Atrium Void & 6×2 Live Stage */}
      {room.type === "garden" && (
        <GardenTile
          w={w}
          d={d}
          variant={room.variant}
          glow={nightGlowIn}
          season={season}
          phase={(room.col * 5 + room.row * 3 + room.floor * 13) * 0.29}
        />
      )}
      {room.type === "road" && <RoadTile w={w} d={d} mask={neighborMask} />}
      {room.type === "car_ramp" && <CarRampTile w={w} d={d} flip={rampFlip} />}
      {room.type === "carpark" && (
        <group rotation={[0, doorRotY, 0]}>
          <CarparkTile w={isEW ? d : w} d={isEW ? w : d} />
        </group>
      )}

      {/* MALL ATRIUM VOID (1×1 open hollow floor tile): sleek glass balcony railings + champagne floor curb + warm under-ledge glow along solid adjacent edges */}
      {room.type === "atrium" && (wallN || wallE || wallS || wallW) && (
        <group>
          {[
            { active: wallN, pos: [0, 0, -d / 2 + 0.06] as [number, number, number], alongX: true, len: w },
            { active: wallS, pos: [0, 0, d / 2 - 0.06] as [number, number, number], alongX: true, len: w },
            { active: wallW, pos: [-w / 2 + 0.06, 0, 0] as [number, number, number], alongX: false, len: d },
            { active: wallE, pos: [w / 2 - 0.06, 0, 0] as [number, number, number], alongX: false, len: d },
          ].map(
            (edge, idx) =>
              edge.active && (
                <group key={`atr-${idx}`} position={edge.pos}>
                  {/* Champagne balcony slab lip */}
                  <mesh position={[0, 0.04, 0]} material={CHAMPAGNE_MAT}>
                    <boxGeometry args={[edge.alongX ? edge.len : 0.14, 0.14, edge.alongX ? 0.14 : edge.len]} />
                  </mesh>
                  {/* Warm recessed LED cove strip glowing beneath the mall balcony */}
                  <mesh
                    geometry={UNIT_BOX_GEOM}
                    position={[0, -0.04, 0]}
                    scale={[edge.alongX ? edge.len - 0.08 : 0.06, 0.04, edge.alongX ? 0.06 : edge.len - 0.08]}
                    material={getGlowMat("#fef3c7", "#fbbf24", 0.75 + nightGlowIn * 0.9)}
                  />
                  {/* Sleek translucent glass atrium railing */}
                  <group position={[0, 0.11, 0]}>
                    <HallBalustrade len={edge.len} alongX={edge.alongX} h={0.82} lobby />
                  </group>
                  {/* Winter: festive warm string lights draped along the atrium balcony rail */}
                  {season === "winter" && (
                    <group rotation={[0, edge.alongX ? 0 : Math.PI / 2, 0]}>
                      <FestiveStringLights len={edge.len - 0.12} y={0.98} sag={0.07} count={5} />
                    </group>
                  )}
                </group>
              ),
          )}
        </group>
      )}

      {/* PERFORMING AREA (6×2 Live Concert & Show Stage): raised gold-lit deck, overhead lighting truss with glowing spotlights, LED equalizer backdrop & speaker stacks! */}
      {room.type === "stage" && (() => {
        const longW = Math.max(w, d);
        const shortD = Math.min(w, d);
        const rotAlongD = d > w;
        const deckW = longW * 0.84;
        const deckD = shortD * 0.46;
        const deckZ = -shortD * 0.22;
        const spotColors = ["#ec4899", "#38bdf8", "#facc15", "#a855f7", "#38bdf8", "#ec4899"];
        return (
          <group rotation={[0, rotAlongD ? Math.PI / 2 : 0, 0]}>
            {/* Viewing plaza carpet arc (+Z front half where the crowd gathers & cheers!) */}
            <mesh position={[0, 0.13, shortD * 0.24]} receiveShadow material={getToonMaterial("#312e81")}>
              <boxGeometry args={[longW - 0.28, 0.025, shortD * 0.44]} />
            </mesh>
            {/* Raised Glossy Stage Deck (-Z back half) */}
            <mesh position={[0, 0.34, deckZ]} castShadow receiveShadow material={getToonMaterial("#0f172a")}>
              <boxGeometry args={[deckW, 0.44, deckD]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
            {/* Polished dark oak/gold performance deck top */}
            <mesh position={[0, 0.568, deckZ]} receiveShadow material={getToonMaterial("#1e293b")}>
              <boxGeometry args={[deckW - 0.16, 0.024, deckD - 0.16]} />
            </mesh>
            {/* Glowing Golden Stage Footlight Ribbon along front edge */}
            <mesh
              geometry={UNIT_BOX_GEOM}
              position={[0, 0.56, deckZ + deckD / 2 + 0.01]}
              scale={[deckW - 0.1, 0.06, 0.06]}
              material={getGlowMat("#fef08a", "#f59e0b", 1.15 + nightGlowIn * 0.8)}
            />
            {/* Twin stage steps on left & right wings */}
            {[-deckW * 0.36, deckW * 0.36].map((sx, idx) => (
              <mesh key={`ststep-${idx}`} position={[sx, 0.22, deckZ + deckD / 2 + 0.16]} material={getToonMaterial("#475569")}>
                <boxGeometry args={[0.9, 0.22, 0.3]} />
              </mesh>
            ))}
            {/* Illuminated Concert LED Backdrop Screen */}
            <group position={[0, 1.38, deckZ - deckD / 2 + 0.12]}>
              <mesh castShadow material={getToonMaterial("#0f172a")}>
                <boxGeometry args={[deckW * 0.66, 1.38, 0.14]} />
              </mesh>
              <mesh position={[0, 0, 0.08]}>
                <boxGeometry args={[deckW * 0.62, 1.22, 0.03]} />
                <meshStandardMaterial
                  color="#c084fc"
                  emissive="#9333ea"
                  emissiveIntensity={0.85 + nightGlowIn * 0.75}
                />
              </mesh>
              {/* Equalizer neon light bars */}
              {[-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4].map((ex, idx) => {
                const bh = 0.38 + ((idx * 3 + 2) % 5) * 0.16;
                return (
                  <mesh key={`eq-${idx}`} position={[ex, -0.52 + bh / 2, 0.11]}>
                    <boxGeometry args={[0.36, bh, 0.04]} />
                    <meshStandardMaterial
                      color={idx % 2 === 0 ? "#fde047" : "#38bdf8"}
                      emissive={idx % 2 === 0 ? "#facc15" : "#0ea5e9"}
                      emissiveIntensity={1.25 + nightGlowIn * 0.6}
                    />
                  </mesh>
                );
              })}
            </group>
            {/* Twin Concert Speaker Stacks flanking the stage */}
            {[-deckW * 0.42, deckW * 0.42].map((sx, idx) => (
              <group key={`spk-${idx}`} position={[sx, 0.57, deckZ - 0.18]}>
                <mesh position={[0, 0.65, 0]} castShadow material={getToonMaterial("#1e293b")}>
                  <boxGeometry args={[0.72, 1.3, 0.64]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {[0.36, 0.92].map((sy, cIdx) => (
                  <mesh key={`cone-${cIdx}`} position={[0, sy, 0.33]} rotation={[Math.PI / 2, 0, 0]} material={getToonMaterial("#475569")}>
                    <cylinderGeometry args={[0.22, 0.22, 0.04, 10]} />
                  </mesh>
                ))}
              </group>
            ))}
            {/* Overhead Concert Lighting Truss Arch & 6 Glowing Color Spotlights */}
            {[-deckW * 0.47, deckW * 0.47].map((px, idx) => (
              <mesh key={`truss-p-${idx}`} position={[px, 1.34, deckZ + deckD * 0.36]} material={TITANIUM_MAT}>
                <boxGeometry args={[0.16, 1.56, 0.16]} />
              </mesh>
            ))}
            <mesh position={[0, 2.1, deckZ + deckD * 0.36]} material={TITANIUM_MAT}>
              <boxGeometry args={[deckW * 0.96, 0.16, 0.18]} />
            </mesh>
            {/* Winter: festive warm string lights swagged beneath the lighting truss */}
            {season === "winter" && (
              <group position={[0, 0, deckZ + deckD * 0.36 + 0.14]}>
                <FestiveStringLights len={deckW * 0.9} y={2.0} sag={0.24} count={13} />
              </group>
            )}
            {spotColors.map((col, idx) => {
              const sx = ((idx - 2.5) / 5) * (deckW * 0.8);
              return (
                <group key={`spot-${idx}`} position={[sx, 1.98, deckZ + deckD * 0.36]}>
                  <mesh material={getToonMaterial("#0f172a")}>
                    <cylinderGeometry args={[0.1, 0.14, 0.22, 8]} />
                  </mesh>
                  <mesh position={[0, -0.11, 0]}>
                    <sphereGeometry args={[0.09, 8, 8]} />
                    <meshStandardMaterial color={col} emissive={col} emissiveIntensity={1.7} />
                  </mesh>
                  {/* Soft translucent spotlight cone washing down onto the stage */}
                  <mesh position={[0, -0.78, -0.25]} rotation={[0.32, 0, 0]} raycast={() => null}>
                    <coneGeometry args={[0.62, 1.35, 10, 1, true]} />
                    <meshBasicMaterial
                      color={col}
                      transparent
                      opacity={0.14 + nightGlowIn * 0.12}
                      depthWrite={false}
                      blending={THREE.AdditiveBlending}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                </group>
              );
            })}
            {/* Center Live Performance Gear (Grand Piano / Keyboard + Twin Mic Stands) */}
            <group position={[0, 0.57, deckZ + 0.08]}>
              <mesh position={[0, 0.38, -0.18]} castShadow material={getToonMaterial("#020617")}>
                <boxGeometry args={[1.3, 0.18, 0.68]} />
              </mesh>
              <mesh position={[0, 0.48, 0.06]} material={getToonMaterial("#f8fafc")}>
                <boxGeometry args={[1.18, 0.04, 0.18]} />
              </mesh>
              {[-0.56, 0.56].map((lx, lIdx) => (
                <mesh key={`pleg-${lIdx}`} position={[lx, 0.18, -0.18]} material={getToonMaterial("#0f172a")}>
                  <boxGeometry args={[0.08, 0.36, 0.56]} />
                </mesh>
              ))}
              {[-1.4, 1.4].map((mx, mIdx) => (
                <group key={`mic-${mIdx}`} position={[mx, 0, 0.22]}>
                  <mesh position={[0, 0.42, 0]} material={TITANIUM_MAT}>
                    <cylinderGeometry args={[0.02, 0.02, 0.84, 6]} />
                  </mesh>
                  <mesh position={[0, 0.86, 0]} material={CHAMPAGNE_MAT}>
                    <sphereGeometry args={[0.065, 8, 8]} />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        );
      })()}

      {/* Hallway / lobby edge walls — solid podium in full-tower ground floor, glass balustrades otherwise */}
      {isFlat && room.type !== "atrium" && room.type !== "stage" && (wallN || wallE || wallS || wallW) && (() => {
        const lobbyLike = room.type === "lobby";
        const inset = opaquePodiumHall ? 0.1 : 0.075;
        return (
          <group>
            {wallN && (
              <group position={[0, 0.12, -d / 2 + inset]}>
                <HallBalustrade len={w} alongX h={hallwayWallH} lobby={lobbyLike} solid={opaquePodiumHall} />
              </group>
            )}
            {wallS && (
              <group position={[0, 0.12, d / 2 - inset]}>
                <HallBalustrade len={w} alongX h={hallwayWallH} lobby={lobbyLike} solid={opaquePodiumHall} />
              </group>
            )}
            {wallW && (
              <group position={[-w / 2 + inset, 0.12, 0]}>
                <HallBalustrade len={d} alongX={false} h={hallwayWallH} lobby={lobbyLike} solid={opaquePodiumHall} />
              </group>
            )}
            {wallE && (
              <group position={[w / 2 - inset, 0.12, 0]}>
                <HallBalustrade len={d} alongX={false} h={hallwayWallH} lobby={lobbyLike} solid={opaquePodiumHall} />
              </group>
            )}
          </group>
        );
      })()}

      {/* Extra Buildable Building Entrance Door (1x1 on Ground perimeter, faces outward toward street) */}
      {room.type === "door" && (
        <group rotation={[0, doorRotY, 0]}>
          {/* Warm cream marble entrance foyer floor */}
          <mesh position={[0, 0.128, 0]} receiveShadow material={getToonMaterial("#fef3c7")}>
            <boxGeometry args={[w - 0.08, 0.016, d - 0.08]} />
          </mesh>
          {/* Welcome red/gold threshold mat extending slightly outward (+Z) */}
          <mesh position={[0, 0.142, d * 0.32]} material={getToonMaterial("#b45309")}>
            <boxGeometry args={[w * 0.72, 0.022, d * 0.42]} />
          </mesh>
          {/* Brushed-gold entrance doorway arch pillars + top header beam along outward edge (+Z) */}
          <mesh position={[-w * 0.42, FLOOR_HEIGHT * 0.44, d * 0.46]} material={getToonMaterial("#f59e0b")}>
            <boxGeometry args={[0.16, FLOOR_HEIGHT * 0.88, 0.2]} />
          </mesh>
          <mesh position={[w * 0.42, FLOOR_HEIGHT * 0.44, d * 0.46]} material={getToonMaterial("#f59e0b")}>
            <boxGeometry args={[0.16, FLOOR_HEIGHT * 0.88, 0.2]} />
          </mesh>
          <mesh position={[0, FLOOR_HEIGHT * 0.86, d * 0.46]} material={getToonMaterial("#d97706")}>
            <boxGeometry args={[w * 0.98, 0.18, 0.24]} />
          </mesh>
          {/* Glowing entrance canopy awning projecting outside */}
          <mesh position={[0, FLOOR_HEIGHT * 0.92, d * 0.72]} material={getToonMaterial("#f59e0b")}>
            <boxGeometry args={[w * 1.06, 0.14, 0.62]} />
          </mesh>
          {/* Sliding entrance door wings — frosted/opaque in full-tower view so G0 does not look hollow */}
          {[-w * 0.3, w * 0.3].map((dx, idx) => (
            <mesh
              key={`bdoor-wing-${idx}`}
              position={[dx, FLOOR_HEIGHT * 0.4, d * 0.46]}
              material={cutawayEnabled ? ENTRANCE_GLASS_MAT : ENTRANCE_OPAQUE_MAT}
            >
              <boxGeometry args={[0.32, FLOOR_HEIGHT * 0.74, 0.06]} />
            </mesh>
          ))}
          {/* Illuminated green/gold entrance header strip */}
          <mesh
            position={[0, FLOOR_HEIGHT * 0.86, d * 0.59]}
            geometry={UNIT_BOX_GEOM}
            scale={[w * 0.58, 0.08, 0.05]}
            material={getGlowMat("#fef08a", "#facc15", 0.9 + nightGlow * 0.7)}
          />
        </group>
      )}

      {/* Mall Escalator 2x1 — twin animated UP/DOWN motorized moving steps with glass balustrades! */}
      {room.type === "escalator" && (() => {
        const escRotY =
          room.width >= room.depth
            ? room.facing === "w"
              ? Math.PI
              : 0
            : room.facing === "n"
              ? Math.PI / 2
              : -Math.PI / 2;
        return <MallEscalator3D rotY={escRotY} nightGlow={nightGlow} />;
      })()}

      {/* Escalator / Stairs 1x1 — open see-through stairwell oriented toward adjacent corridor/lobby! */}
      {room.type === "stairs" && (
        <group rotation={[0, doorRotY, 0]}>
          {/* Slim open 4-edge perimeter stairwell curb frame (leaves center 100% open to see the floor below!) */}
          {[
            { pos: [0, 0.06, -d * 0.45] as [number, number, number], size: [w - 0.04, 0.1, 0.12] as [number, number, number] },
            { pos: [0, 0.06, d * 0.45] as [number, number, number], size: [w - 0.04, 0.1, 0.12] as [number, number, number] },
            { pos: [-w * 0.45, 0.06, 0] as [number, number, number], size: [0.12, 0.1, d - 0.24] as [number, number, number] },
            { pos: [w * 0.45, 0.06, 0] as [number, number, number], size: [0.12, 0.1, d - 0.24] as [number, number, number] },
          ].map((beam, idx) => (
            <mesh key={`scurb-${idx}`} position={beam.pos} receiveShadow material={getToonMaterial("#cbd5e1")}>
              <boxGeometry args={beam.size} />
            </mesh>
          ))}
          {/* 4 vertical stairwell frame posts connecting floor f to f+1 */}
          {[
            [-w * 0.44, -d * 0.44],
            [w * 0.44, -d * 0.44],
            [-w * 0.44, d * 0.44],
            [w * 0.44, d * 0.44],
          ].map(([px, pz], idx) => (
            <mesh
              key={`sp-${idx}`}
              position={[px, FLOOR_HEIGHT / 2, pz]}
              material={getToonMaterial("#475569")}
            >
              <boxGeometry args={[0.1, FLOOR_HEIGHT, 0.1]} />
            </mesh>
          ))}
          {/* Translucent stairwell side glass panels */}
          {[-w * 0.44, w * 0.44].map((sx, idx) => (
            <mesh key={`sg-${idx}`} position={[sx, FLOOR_HEIGHT / 2, 0]}>
              <boxGeometry args={[0.04, FLOOR_HEIGHT, d - 0.16]} />
              <meshStandardMaterial
                color="#a5b4fc"
                transparent
                opacity={0.22}
                depthWrite={false}
              />
            </mesh>
          ))}
          {/* U-shaped switchback: flight A climbs away from the entrance (local +Z) on the left half,
              turns 180° on a mid landing at the back, and flight B climbs back to the SAME side on the right half */}
          {(() => {
            const steps = 5;
            const rise = FLOOR_HEIGHT / (steps * 2 + 2);
            const run = (d * 0.48) / (steps - 1);
            const zFront = d * 0.34;
            const zBack = zFront - run * (steps - 1);
            const flightW = w * 0.4;
            const flightX = w * 0.215;
            const tread = 0.14;
            const railLift = 0.42;
            const railLen = Math.hypot(rise * (steps - 1), run * (steps - 1));
            const railAngle = Math.atan2(rise * (steps - 1), run * (steps - 1));
            const landingTop = rise * (steps + 1);
            const landingDepth = zBack - run / 2 + d * 0.44;
            return (
              <>
                {Array.from({ length: steps }).map((_, i) => (
                  <mesh
                    key={`fa-${i}`}
                    position={[-flightX, (i + 1) * rise - tread / 2, zFront - i * run]}
                    receiveShadow
                    material={getToonMaterial(i % 2 === 0 ? "#cbd5e1" : "#94a3b8")}
                  >
                    <boxGeometry args={[flightW, tread, run + 0.02]} />
                  </mesh>
                ))}
                {/* Mid-level turning landing spanning both flights at the back of the stairwell */}
                <mesh
                  position={[0, landingTop - tread / 2, -d * 0.44 + landingDepth / 2]}
                  receiveShadow
                  material={getToonMaterial("#e2e8f0")}
                >
                  <boxGeometry args={[w * 0.84, tread, landingDepth]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {Array.from({ length: steps }).map((_, i) => (
                  <mesh
                    key={`fb-${i}`}
                    position={[flightX, landingTop + (i + 1) * rise - tread / 2, zBack + i * run]}
                    receiveShadow
                    material={getToonMaterial(i % 2 === 0 ? "#cbd5e1" : "#94a3b8")}
                  >
                    <boxGeometry args={[flightW, tread, run + 0.02]} />
                  </mesh>
                ))}
                {/* Slim translucent glass divider between the two flights (keeps sightline clear to lower floor!) */}
                <mesh
                  position={[0, landingTop / 2 + FLOOR_HEIGHT * 0.22, (zFront + zBack) / 2 + run / 2]}
                >
                  <boxGeometry args={[0.04, landingTop + FLOOR_HEIGHT * 0.24, zFront - zBack + run]} />
                  <meshStandardMaterial
                    color="#c7d2fe"
                    transparent
                    opacity={0.28}
                    depthWrite={false}
                  />
                </mesh>
                {/* Sloped handrails: flight A rises toward -Z, flight B rises back toward +Z */}
                {[
                  { x: -w * 0.42, y: rise * (steps / 2 + 0.5) + railLift, angle: railAngle },
                  { x: w * 0.42, y: landingTop + rise * (steps / 2 + 0.5) + railLift, angle: -railAngle },
                ].map((rail, idx) => (
                  <mesh
                    key={`rail-${idx}`}
                    position={[rail.x, rail.y, (zFront + zBack) / 2]}
                    rotation={[rail.angle, 0, 0]}
                    material={getToonMaterial("#6366f1")}
                  >
                    <boxGeometry args={[0.08, 0.1, railLen + run]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                ))}
                {/* Landing guard rail across the back */}
                <mesh
                  position={[0, landingTop + railLift, -d * 0.44]}
                  material={getToonMaterial("#6366f1")}
                >
                  <boxGeometry args={[w * 0.84, 0.1, 0.08]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
              </>
            );
          })()}
          {/* Active floor highlight rim on stairwell */}
          {isActiveSlice && (
            <mesh position={[0, 0.09, 0]}>
              <boxGeometry args={[w - 0.04, 0.08, d - 0.04]} />
              <meshStandardMaterial
                color="#818cf8"
                emissive="#6366f1"
                emissiveIntensity={0.6}
                transparent
                opacity={0.7}
              />
            </mesh>
          )}
        </group>
      )}

      {/* ROOFTOP HELIPAD (3x3): Open-air elevated landing deck, yellow H circle, blinking beacons & cartoon helicopter! */}
      {isHelipad && (
        <group rotation={[0, doorRotY, 0]}>
          {/* Elevated concrete landing pad deck with comic outline */}
          <mesh
            position={[0, 0.22, 0]}
            castShadow
            receiveShadow
            material={getToonMaterial("#94a3b8")}
          >
            <boxGeometry args={[innerW - 0.16, 0.22, innerD - 0.16]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>

          {/* Dark asphalt landing surface */}
          <mesh position={[0, 0.335, 0]} receiveShadow material={getToonMaterial("#334155")}>
            <boxGeometry args={[innerW - 0.54, 0.03, innerD - 0.54]} />
          </mesh>

          {/* Low yellow perimeter hazard curb strips */}
          {[
            [0, 0.35, -innerD / 2 + 0.18, innerW - 0.32, 0.08, 0.14],
            [0, 0.35, innerD / 2 - 0.18, innerW - 0.32, 0.08, 0.14],
            [-innerW / 2 + 0.18, 0.35, 0, 0.14, 0.08, innerD - 0.32],
            [innerW / 2 - 0.18, 0.35, 0, 0.14, 0.08, innerD - 0.32],
          ].map(([px, py, pz, bx, by, bz], idx) => (
            <mesh key={idx} position={[px, py, pz]} material={getToonMaterial("#facc15")}>
              <boxGeometry args={[bx, by, bz]} />
            </mesh>
          ))}

          {/* Bold yellow painted landing circle */}
          <mesh position={[0, 0.355, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.85, 2.22, 28]} />
            <meshBasicMaterial color="#fde047" />
          </mesh>

          {/* Bold yellow painted "H" emblem */}
          <group position={[0, 0.358, 0]}>
            <mesh position={[-0.58, 0, 0]}>
              <boxGeometry args={[0.28, 0.02, 1.75]} />
              <meshBasicMaterial color="#fde047" />
            </mesh>
            <mesh position={[0.58, 0, 0]}>
              <boxGeometry args={[0.28, 0.02, 1.75]} />
              <meshBasicMaterial color="#fde047" />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[1.18, 0.02, 0.28]} />
              <meshBasicMaterial color="#fde047" />
            </mesh>
          </group>

          {/* 4 blinking corner aviation lights */}
          {[
            [-innerW / 2 + 0.38, -innerD / 2 + 0.38],
            [innerW / 2 - 0.38, -innerD / 2 + 0.38],
            [-innerW / 2 + 0.38, innerD / 2 - 0.38],
            [innerW / 2 - 0.38, innerD / 2 - 0.38],
          ].map(([lx, lz], idx) => (
            <group key={idx} position={[lx, 0.34, lz]}>
              <mesh position={[0, 0.14, 0]} material={getToonMaterial("#1e293b")}>
                <cylinderGeometry args={[0.09, 0.12, 0.26, 8]} />
              </mesh>
              <mesh position={[0, 0.33, 0]}>
                <sphereGeometry args={[0.14, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    padLightMatsRef.current[idx] = el;
                  }}
                  color={idx % 2 === 0 ? "#fde047" : "#ef4444"}
                  emissive={idx % 2 === 0 ? "#f59e0b" : "#ef4444"}
                  emissiveIntensity={1.2}
                />
              </mesh>
            </group>
          ))}

          {/* Cute low-poly Cartoon Helicopter parked/hovering on the pad */}
          <group ref={heliGroupRef} position={[0, 0.36, 0]} rotation={[0, -Math.PI / 5, 0]}>
            {/* Landing skids */}
            {[-0.54, 0.54].map((sz, idx) => (
              <group key={idx} position={[0, 0.06, sz]}>
                <mesh material={getToonMaterial("#334155")} castShadow>
                  <boxGeometry args={[1.75, 0.08, 0.1]} />
                </mesh>
                {[-0.36, 0.36].map((sx, j) => (
                  <mesh key={j} position={[sx, 0.2, 0]} material={getToonMaterial("#475569")}>
                    <boxGeometry args={[0.08, 0.34, 0.08]} />
                  </mesh>
                ))}
              </group>
            ))}

            {/* Rounded colorful fuselage */}
            <mesh
              position={[0.15, 0.68, 0]}
              castShadow
              material={getToonMaterial(room.variant % 2 === 0 ? "#ef4444" : "#0284c7")}
            >
              <boxGeometry args={[1.65, 0.78, 1.02]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
            {/* White/gold racing stripe */}
            <mesh position={[0.15, 0.56, 0]} material={getToonMaterial("#fef9c3")}>
              <boxGeometry args={[1.68, 0.14, 1.05]} />
            </mesh>
            {/* Glossy cyan bubble cockpit nose (+X) */}
            <mesh position={[0.82, 0.76, 0]} castShadow>
              <boxGeometry args={[0.56, 0.54, 0.92]} />
              <meshStandardMaterial
                color="#7dd3fc"
                emissive="#38bdf8"
                emissiveIntensity={0.25 + nightGlow * 0.45}
                roughness={0.2}
                metalness={0.15}
              />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>

            {/* Tapered tail boom (-X) */}
            <mesh
              position={[-1.18, 0.74, 0]}
              castShadow
              material={getToonMaterial(room.variant % 2 === 0 ? "#dc2626" : "#0369a1")}
            >
              <boxGeometry args={[1.38, 0.24, 0.24]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
            {/* Vertical tail stabilizer fin */}
            <mesh
              position={[-1.82, 0.96, 0]}
              castShadow
              material={getToonMaterial("#facc15")}
            >
              <boxGeometry args={[0.3, 0.56, 0.1]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
            {/* Spinning tail rotor */}
            <group ref={tailRotorRef} position={[-1.82, 0.98, 0.14]}>
              <mesh material={getToonMaterial("#1e293b")}>
                <boxGeometry args={[0.06, 0.62, 0.04]} />
              </mesh>
              <mesh material={getToonMaterial("#1e293b")}>
                <boxGeometry args={[0.06, 0.04, 0.62]} />
              </mesh>
            </group>

            {/* Top rotor mast & spinning 4-blade main rotor */}
            <mesh position={[0.12, 1.18, 0]} material={getToonMaterial("#334155")}>
              <cylinderGeometry args={[0.1, 0.14, 0.26, 8]} />
            </mesh>
            <group ref={mainRotorRef} position={[0.12, 1.32, 0]}>
              <mesh material={getToonMaterial("#1e293b")} castShadow>
                <boxGeometry args={[3.5, 0.05, 0.16]} />
              </mesh>
              <mesh material={getToonMaterial("#1e293b")} castShadow>
                <boxGeometry args={[0.16, 0.05, 3.5]} />
              </mesh>
              <mesh position={[0, 0.05, 0]} material={getToonMaterial("#facc15")}>
                <cylinderGeometry args={[0.18, 0.18, 0.1, 10]} />
              </mesh>
            </group>
          </group>
        </group>
      )}

      {/* Enclosed 2D Room Shell (doorway on room.doorSide) + Procedural Cartoon Furniture (oriented toward room.facing!) */}
      {!isFlat && room.type !== "stairs" && room.type !== "escalator" && !isHelipad && (() => {
        // Map world-space building-boundary mask (N/E/S/W) into local shellRotY space (+Z = effectiveDoorSide):
        // Full-tower view keeps ground-floor shells opaque (matches solid podium cladding outside).
        const allowWindows =
          room.floor >= 0 && room.type !== "cinema" && !(room.floor === 0 && !cutawayEnabled);
        const backBit =
          effectiveDoorSide === "s"
            ? MASK_N
            : effectiveDoorSide === "n"
              ? MASK_S
              : effectiveDoorSide === "e"
                ? MASK_W
                : MASK_E;
        const leftBit =
          effectiveDoorSide === "s"
            ? MASK_W
            : effectiveDoorSide === "n"
              ? MASK_E
              : effectiveDoorSide === "e"
                ? MASK_S
                : MASK_N;
        const rightBit =
          effectiveDoorSide === "s"
            ? MASK_E
            : effectiveDoorSide === "n"
              ? MASK_W
              : effectiveDoorSide === "e"
                ? MASK_N
                : MASK_S;
        const backWin = allowWindows && (exteriorMask & backBit) !== 0;
        const leftWin = allowWindows && (exteriorMask & leftBit) !== 0;
        const rightWin = allowWindows && (exteriorMask & rightBit) !== 0;
        const sillH = 0.4;
        const backMat = getToonMaterial(shadeHex(room.type === "ski" ? "#7dd3fc" : backWallColor, shade));
        const sideMat = getToonMaterial(shadeHex(room.type === "ski" ? "#e0f2fe" : sideWallColor, shade));
        const capMat = getToonMaterial(shadeHex(WALL_CAP_COLOR, shade));

        return (
        <group ref={interiorRef}>
        <group rotation={[0, shellRotY, 0]}>
          {/* Back wall: panoramic window sill + slim frame when on building boundary, solid satin plaster inside! */}
          {backWin ? (
            <group position={[0, 0.1, -shellD / 2 + 0.08]}>
              <mesh position={[0, sillH / 2, 0]} receiveShadow material={backMat}>
                <boxGeometry args={[shellW - 0.08, sillH, 0.12]} />
              </mesh>
              <mesh position={[0, sillH + 0.015, 0]} material={CHAMPAGNE_MAT}>
                <boxGeometry args={[shellW - 0.06, 0.03, 0.16]} />
              </mesh>
              <mesh position={[0, backWallH - 0.03, 0]} material={capMat}>
                <boxGeometry args={[shellW - 0.06, 0.06, 0.12]} />
              </mesh>
              {[-shellW / 2 + 0.09, shellW / 2 - 0.09].map((jx, jIdx) => (
                <mesh key={`bj-${jIdx}`} position={[jx, backWallH / 2, 0]} material={CHAMPAGNE_MAT}>
                  <boxGeometry args={[0.08, backWallH, 0.12]} />
                </mesh>
              ))}
              {windowDressing && (
                <group position={[0, 0, 0.1]}>
                  <WindowDressing kind={windowDressing} len={shellW} h={backWallH} alongX colorIdx={room.variant} />
                </group>
              )}
            </group>
          ) : (
            <>
              <mesh
                position={[0, backWallH / 2 + 0.1, -shellD / 2 + 0.08]}
                castShadow
                receiveShadow
                material={backMat}
              >
                <boxGeometry args={[shellW - 0.08, backWallH, 0.14]} />
              </mesh>
              <mesh
                geometry={UNIT_BOX_GEOM}
                material={capMat}
                position={[0, backWallH + 0.115, -shellD / 2 + 0.08]}
                scale={[shellW - 0.04, 0.03, 0.18]}
              />
            </>
          )}

          {/* Left & Right side walls: panoramic window bays whenever facing the building exterior boundary! */}
          {[
            { sx: -shellW / 2 + 0.08, isWin: leftWin, key: "left" },
            { sx: shellW / 2 - 0.08, isWin: rightWin, key: "right" },
          ].map(({ sx, isWin, key }) =>
            isWin ? (
              <group key={key} position={[sx, 0.1, 0]}>
                <mesh position={[0, sillH / 2, 0]} receiveShadow material={sideMat}>
                  <boxGeometry args={[0.12, sillH, shellD - 0.08]} />
                </mesh>
                <mesh position={[0, sillH + 0.015, 0]} material={CHAMPAGNE_MAT}>
                  <boxGeometry args={[0.16, 0.03, shellD - 0.06]} />
                </mesh>
                <mesh position={[0, wallH - 0.03, 0]} material={capMat}>
                  <boxGeometry args={[0.12, 0.06, shellD - 0.06]} />
                </mesh>
                {[-shellD / 2 + 0.09, shellD / 2 - 0.09].map((jz, jIdx) => (
                  <mesh key={`sj-${jIdx}`} position={[0, wallH / 2, jz]} material={CHAMPAGNE_MAT}>
                    <boxGeometry args={[0.12, wallH, 0.08]} />
                  </mesh>
                ))}
                {windowDressing && (
                  <group position={[sx < 0 ? 0.1 : -0.1, 0, 0]}>
                    <WindowDressing kind={windowDressing} len={shellD} h={wallH} alongX={false} colorIdx={room.variant} />
                  </group>
                )}
              </group>
            ) : (
              <group key={key}>
                <mesh
                  position={[sx, wallH / 2 + 0.1, 0]}
                  castShadow
                  receiveShadow
                  material={sideMat}
                >
                  <boxGeometry args={[0.14, wallH, shellD - 0.08]} />
                </mesh>
                <mesh
                  geometry={UNIT_BOX_GEOM}
                  material={capMat}
                  position={[sx, wallH + 0.115, 0]}
                  scale={[0.18, 0.03, shellD - 0.04]}
                />
              </group>
            ),
          )}

          {/* Warm recessed ceiling cove strip washing the back wall (off when the room is dark) */}
          {!lightsOff && (
            <mesh
              geometry={UNIT_BOX_GEOM}
              material={getGlowMat("#fff7e0", "#fcd38d", 0.6 + nightGlow * 0.9)}
              position={[0, backWallH + 0.02, -shellD / 2 + 0.17]}
              scale={[Math.max(0.2, shellW - 0.4), 0.04, 0.05]}
            />
          )}

          {/* Front partition walls with wide doorway opening on the door side (+Z in shell space) */}
          {room.type !== "carpark" && (
            <>
              <mesh
                position={[
                  -shellW / 2 + leftPartitionWidth / 2,
                  frontWallH / 2 + 0.1,
                  shellD / 2 - 0.08,
                ]}
                castShadow
                material={getToonMaterial(shadeHex(def.accentColor, shade))}
              >
                <boxGeometry args={[leftPartitionWidth, frontWallH, 0.12]} />
              </mesh>
              <mesh
                position={[
                  shellW / 2 - rightPartitionWidth / 2,
                  frontWallH / 2 + 0.1,
                  shellD / 2 - 0.08,
                ]}
                castShadow
                material={getToonMaterial(shadeHex(def.accentColor, shade))}
              >
                <boxGeometry args={[rightPartitionWidth, frontWallH, 0.12]} />
              </mesh>
              <mesh
                position={[doorOffset, 0.14, shellD / 2 - 0.08]}
                material={getToonMaterial(shadeHex(def.accentColor, shade))}
              >
                <boxGeometry args={[doorwayWidth, 0.04, 0.28]} />
              </mesh>
              {/* Doorframe jambs + lintel header framing the opening */}
              {[-1, 1].map((side) => (
                <mesh
                  key={`jamb-${side}`}
                  position={[doorOffset + side * (doorwayWidth / 2 + 0.04), frontWallH / 2 + 0.1, shellD / 2 - 0.08]}
                  geometry={UNIT_BOX_GEOM}
                  scale={[0.08, frontWallH, 0.18]}
                  material={getToonMaterial(shadeHex("#c9b48a", shade))}
                />
              ))}
              <mesh
                position={[doorOffset, frontWallH + 0.06, shellD / 2 - 0.08]}
                geometry={UNIT_BOX_GEOM}
                scale={[doorwayWidth + 0.16, 0.1, 0.2]}
                material={getToonMaterial(shadeHex(def.accentColor, shade * 0.8))}
              />
              {/* Frosted glass portal transom + glowing architectural header above the doorway */}
              <mesh
                position={[doorOffset, frontWallH * 0.86, shellD / 2 - 0.02]}
                geometry={UNIT_BOX_GEOM}
                scale={[doorwayWidth - 0.04, frontWallH * 0.2, 0.03]}
                material={TRANSOM_GLASS_MAT}
              />
              {!lightsOff && (
                <mesh
                  position={[doorOffset, frontWallH + 0.06, shellD / 2 + 0.03]}
                  geometry={UNIT_BOX_GEOM}
                  scale={[doorwayWidth * 0.6, 0.06, 0.03]}
                  material={getGlowMat("#fef08a", def.accentColor, 0.7 + nightGlow * 0.8)}
                />
              )}
            </>
          )}
        </group>
        <group rotation={[0, doorRotY, 0]}>

          {/* MALL BOUTIQUE (2x2) interior: striped awning, display racks, counter */}
          {room.type === "mall" && (
            <group>
              {Array.from({ length: 5 }).map((_, i) => (
                <mesh
                  key={i}
                  position={[
                    ((i - 2) / 5) * (innerW - 0.2),
                    wallH * 0.88 + 0.12,
                    innerD / 2 + 0.16,
                  ]}
                  rotation={[0.25, 0, 0]}
                  castShadow
                  material={getToonMaterial(i % 2 === 0 ? mallTheme.awningA : mallTheme.awningB)}
                >
                  <boxGeometry args={[(innerW - 0.2) / 5, 0.1, 0.52]} />
                </mesh>
              ))}
              <mesh
                position={[-innerW * 0.24, 0.48, -innerD * 0.24]}
                castShadow
                material={getToonMaterial(mallTheme.accent)}
              >
                <boxGeometry args={[innerW * 0.36, 0.72, 0.55]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh
                position={[innerW * 0.22, 0.45, -innerD * 0.22]}
                castShadow
                material={getToonMaterial(mallTheme.rack)}
              >
                <boxGeometry args={[innerW * 0.32, 0.65, 0.52]} />
              </mesh>
              <mesh
                position={[innerW * 0.16, 0.86, -innerD * 0.22]}
                material={getToonMaterial("#facc15")}
              >
                <boxGeometry args={[0.26, 0.24, 0.26]} />
              </mesh>
              <mesh
                position={[innerW * 0.28, 0.88, -innerD * 0.22]}
                material={getToonMaterial("#38bdf8")}
              >
                <boxGeometry args={[0.22, 0.28, 0.22]} />
              </mesh>
            </group>
          )}

          {/* SKY MUSEUM (3x2): marble gallery, velvet ropes, glass vitrine centerpiece, art wall & donation box */}
          {room.type === "museum" && (
            <MuseumInterior3D
              innerW={innerW}
              innerD={innerD}
              wallH={backWallH}
              exhibitId={room.exhibitId}
              upgradeLevel={room.upgradeLevel}
              nightGlow={nightGlow}
              lit={!lightsOff}
              shade={shade}
              phase={(room.col * 5 + room.row * 7 + room.floor * 13) * 0.41}
            />
          )}

          {/* FOOD COURT (2x2): Burger Diner / Ramen Bar / Bakery Café / Taco Plaza by variant */}
          {room.type === "foodcourt" && <FoodcourtInterior W={innerW} D={innerD} H={backWallH} variant={room.variant} glow={nightGlow} lit={!lightsOff} sh={shade} />}

          {/* COMMERCIAL OFFICE (3x2) interior: 6 desk workstations with glowing monitors & swivel chairs for seated workers */}
          {room.type === "commercial" && (
            <group>
              {getCommercialWorkstations(innerW, innerD).map((ws, i) => (
                <group key={i} position={[ws.deskX, 0.12, ws.deskZ]}>
                  {/* Desk tabletop */}
                  <mesh
                    position={[0, 0.38, 0]}
                    castShadow
                    material={getToonMaterial(officeTheme.desk)}
                  >
                    <boxGeometry args={[1.18, 0.08, 0.56]} />
                  </mesh>
                  {/* Desk legs */}
                  {[-0.48, 0.48].map((lx, li) => (
                    <mesh key={li} position={[lx, 0.19, 0]} material={getToonMaterial("#94a3b8")}>
                      <boxGeometry args={[0.07, 0.36, 0.44]} />
                    </mesh>
                  ))}
                  {/* Glowing computer monitor */}
                  <mesh position={[0, 0.59, -0.14]}>
                    <boxGeometry args={[0.46, 0.28, 0.05]} />
                    <meshStandardMaterial
                      color="#38bdf8"
                      emissive="#38bdf8"
                      emissiveIntensity={0.45 + nightGlow * 0.9}
                    />
                  </mesh>
                  {/* Tiny keyboard on desk */}
                  <mesh position={[0, 0.43, 0.06]} material={getToonMaterial("#334155")}>
                    <boxGeometry args={[0.32, 0.025, 0.12]} />
                  </mesh>
                  {/* Swivel office chair (seat cushion + backrest behind seated worker!) */}
                  <group position={[0, 0, ws.chairZ - ws.deskZ]}>
                    {/* Chair base column */}
                    <mesh position={[0, 0.12, 0]} material={getToonMaterial("#334155")}>
                      <cylinderGeometry args={[0.05, 0.16, 0.22, 8]} />
                    </mesh>
                    {/* Seat cushion */}
                    <mesh
                      position={[0, 0.24, 0]}
                      castShadow
                      material={getToonMaterial(officeTheme.chair)}
                    >
                      <boxGeometry args={[0.38, 0.08, 0.36]} />
                    </mesh>
                    {/* Chair backrest (at +Z behind seated worker facing -Z monitor!) */}
                    <mesh
                      position={[0, 0.44, 0.16]}
                      castShadow
                      material={getToonMaterial(officeTheme.chair)}
                    >
                      <boxGeometry args={[0.36, 0.36, 0.07]} />
                    </mesh>
                  </group>
                </group>
              ))}
              <group position={[innerW * 0.42, 0.12, innerD * 0.34]}>
                <mesh position={[0, 0.18, 0]} castShadow material={getToonMaterial("#e2e8f0")}>
                  <cylinderGeometry args={[0.16, 0.13, 0.34, 8]} />
                </mesh>
                <mesh position={[0, 0.48, 0]} castShadow material={getToonMaterial("#22c55e")}>
                  <dodecahedronGeometry args={[0.26, 0]} />
                </mesh>
              </group>
            </group>
          )}

          {/* RESIDENTIAL CONDO (3x2): Scandi Loft / Mid-Century Flat / Tatami Suite / Marble Penthouse by variant */}
          {room.type === "residential" && <ResidentialInterior W={innerW} D={innerD} H={backWallH} variant={room.variant} glow={nightGlow} lit={!lightsOff} sh={shade} />}

          {/* TOILET / RESTROOM (2x1) interior: tiled floor, 2 porcelain toilet stalls, vanity sinks, mirror & WC signage */}
          {room.type === "toilet" && (
            <group>
              {/* Crisp aqua/white checkerboard ceramic tile inlays */}
              {[-innerW * 0.34, -innerW * 0.12, innerW * 0.12, innerW * 0.34].map((tx, idx) => (
                <mesh
                  key={`tile-${idx}`}
                  position={[tx, 0.132, idx % 2 === 0 ? -innerD * 0.14 : innerD * 0.14]}
                  material={getToonMaterial("#67e8f9")}
                >
                  <boxGeometry args={[innerW * 0.18, 0.015, innerD * 0.38]} />
                </mesh>
              ))}

              {/* Two toilet stalls on the left half: cyan stall dividers + white porcelain toilet bowls & cisterns */}
              {[-innerW * 0.34, -innerW * 0.06].map((sx, idx) => (
                <group key={`stall-${idx}`} position={[sx, 0.12, -innerD * 0.18]}>
                  {/* Porcelain toilet base & bowl */}
                  <mesh position={[0, 0.18, 0.08]} castShadow material={getToonMaterial("#ffffff")}>
                    <cylinderGeometry args={[0.17, 0.13, 0.32, 10]} />
                  </mesh>
                  {/* Porcelain toilet seat rim */}
                  <mesh position={[0, 0.35, 0.1]} material={getToonMaterial("#e0f2fe")}>
                    <cylinderGeometry args={[0.18, 0.18, 0.05, 10]} />
                  </mesh>
                  {/* Back water cistern tank */}
                  <mesh position={[0, 0.44, -0.15]} castShadow material={getToonMaterial("#f8fafc")}>
                    <boxGeometry args={[0.32, 0.46, 0.16]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  {/* Chrome flush lever */}
                  <mesh position={[0.12, 0.62, -0.06]} material={getToonMaterial("#38bdf8")}>
                    <boxGeometry args={[0.08, 0.04, 0.04]} />
                  </mesh>
                </group>
              ))}

              {/* Stall privacy partition walls */}
              {[-innerW * 0.2, innerW * 0.08].map((px, idx) => (
                <mesh
                  key={`part-${idx}`}
                  position={[px, 0.56, -innerD * 0.1]}
                  castShadow
                  material={getToonMaterial("#0891b2")}
                >
                  <boxGeometry args={[0.07, 0.86, innerD * 0.62]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
              ))}

              {/* Washbasin vanity counter + twin porcelain sinks + glowing mirror on the right side */}
              <group position={[innerW * 0.3, 0.12, -innerD * 0.2]}>
                {/* Vanity cabinet */}
                <mesh position={[0, 0.36, 0]} castShadow material={getToonMaterial("#e2e8f0")}>
                  <boxGeometry args={[innerW * 0.3, 0.56, 0.44]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Twin sink basins */}
                {[-0.28, 0.28].map((bx, i) => (
                  <group key={`sink-${i}`} position={[bx, 0.65, 0.02]}>
                    <mesh material={getToonMaterial("#38bdf8")}>
                      <cylinderGeometry args={[0.14, 0.11, 0.06, 10]} />
                    </mesh>
                    <mesh position={[0, 0.09, -0.14]} material={getToonMaterial("#64748b")}>
                      <boxGeometry args={[0.05, 0.14, 0.1]} />
                    </mesh>
                  </group>
                ))}
                {/* Bright vanity mirror mounted on back wall */}
                <mesh position={[0, 0.96, -0.22]}>
                  <boxGeometry args={[innerW * 0.26, 0.42, 0.04]} />
                  <meshStandardMaterial
                    color="#bae6fd"
                    emissive="#7dd3fc"
                    emissiveIntensity={0.35 + nightGlow * 0.65}
                    metalness={0.5}
                    roughness={0.15}
                  />
                </mesh>
              </group>

              {/* Cute blue/pink WC signage plaques on front partition */}
              <mesh
                position={[-innerW * 0.32, wallH * 0.68, innerD / 2 - 0.01]}
                material={getToonMaterial("#0284c7")}
              >
                <boxGeometry args={[0.26, 0.26, 0.05]} />
              </mesh>
              <mesh
                position={[innerW * 0.32, wallH * 0.68, innerD / 2 - 0.01]}
                material={getToonMaterial("#ec4899")}
              >
                <boxGeometry args={[0.26, 0.26, 0.05]} />
              </mesh>
            </group>
          )}

          {/* SECURITY HUB (2x2): navy control desk, 3-screen CCTV monitor wall, bollards & spinning blue/cyan beacon! */}
          {room.type === "security" && (
            <group>
              {/* Navy/royal-blue wrap-around control desk */}
              <mesh
                position={[0, 0.48, -innerD * 0.04]}
                castShadow
                material={getToonMaterial("#1e3a8a")}
              >
                <boxGeometry args={[innerW * 0.68, 0.72, 0.68]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {/* Glowing cyan keyboard/radar control surface */}
              <mesh position={[0, 0.86, -innerD * 0.04]}>
                <boxGeometry args={[innerW * 0.54, 0.04, 0.36]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#0ea5e9"
                  emissiveIntensity={0.6 + nightGlow * 0.65}
                />
              </mesh>
              {/* Operator chair */}
              <mesh
                position={[0, 0.34, innerD * 0.18]}
                castShadow
                material={getToonMaterial("#2563eb")}
              >
                <boxGeometry args={[0.42, 0.44, 0.38]} />
              </mesh>

              {/* Glowing 3-screen CCTV monitor wall mounted on back wall */}
              <group position={[0, backWallH * 0.62, -innerD / 2 + 0.22]}>
                <mesh material={getToonMaterial("#0f172a")} castShadow>
                  <boxGeometry args={[innerW * 0.78, 0.64, 0.12]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {[-innerW * 0.24, 0, innerW * 0.24].map((mx, idx) => (
                  <mesh key={idx} position={[mx, 0, 0.07]}>
                    <boxGeometry args={[innerW * 0.21, 0.44, 0.04]} />
                    <meshStandardMaterial
                      color={idx === 1 ? "#34d399" : "#38bdf8"}
                      emissive={idx === 1 ? "#10b981" : "#0ea5e9"}
                      emissiveIntensity={0.75 + nightGlow * 0.75}
                    />
                  </mesh>
                ))}
              </group>

              {/* Front safety bollards */}
              {[-innerW * 0.34, innerW * 0.34].map((bx, idx) => (
                <group key={idx} position={[bx, 0.12, innerD * 0.3]}>
                  <mesh position={[0, 0.3, 0]} castShadow material={getToonMaterial("#1e3a8a")}>
                    <cylinderGeometry args={[0.11, 0.13, 0.6, 8]} />
                  </mesh>
                  <mesh position={[0, 0.46, 0]} material={getToonMaterial("#38bdf8")}>
                    <cylinderGeometry args={[0.12, 0.12, 0.12, 8]} />
                  </mesh>
                </group>
              ))}

              {/* Spinning blue/cyan beacon dome mounted on right security stanchion */}
              <group position={[innerW * 0.34, 0.12, -innerD * 0.22]}>
                <mesh position={[0, 0.56, 0]} castShadow material={getToonMaterial("#1e293b")}>
                  <cylinderGeometry args={[0.12, 0.16, 1.12, 8]} />
                </mesh>
                <group ref={securityBeaconRef} position={[0, 1.24, 0]}>
                  <mesh position={[0.08, 0, 0]}>
                    <boxGeometry args={[0.16, 0.18, 0.12]} />
                    <meshStandardMaterial
                      color="#38bdf8"
                      emissive="#0284c7"
                      emissiveIntensity={1.6}
                    />
                  </mesh>
                  <mesh position={[-0.08, 0, 0]}>
                    <boxGeometry args={[0.16, 0.18, 0.12]} />
                    <meshStandardMaterial
                      color="#67e8f9"
                      emissive="#22d3ee"
                      emissiveIntensity={1.6}
                    />
                  </mesh>
                </group>
                {/* Translucent cyan beacon glass dome */}
                <mesh position={[0, 1.22, 0]}>
                  <sphereGeometry args={[0.22, 12, 10]} />
                  <meshStandardMaterial
                    color="#7dd3fc"
                    emissive="#38bdf8"
                    emissiveIntensity={0.45 + nightGlow * 0.5}
                    transparent
                    opacity={0.48}
                  />
                </mesh>
              </group>
            </group>
          )}

          {/* HOTEL COUNTER (2x1): grand marble check-in desk, brass concierge bell, room key wall & gold canopy */}
          {room.type === "hotel_counter" && (
            <group>
              {/* Plush burgundy & gold runner carpet */}
              <mesh position={[0, 0.13, 0.18]} material={getToonMaterial("#991b1b")}>
                <boxGeometry args={[innerW * 0.86, 0.02, innerD * 0.44]} />
              </mesh>
              <mesh position={[0, 0.142, 0.18]} material={getToonMaterial("#facc15")}>
                <boxGeometry args={[innerW * 0.78, 0.015, innerD * 0.34]} />
              </mesh>
              {/* Polished walnut & gold check-in counter */}
              <mesh position={[0, 0.52, -0.22]} castShadow material={getToonMaterial("#78350f")}>
                <boxGeometry args={[innerW * 0.78, 0.8, 0.56]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[0, 0.94, -0.22]} castShadow material={getToonMaterial("#fef3c7")}>
                <boxGeometry args={[innerW * 0.84, 0.08, 0.64]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {/* Brass service bell & computer monitor on counter */}
              <mesh position={[-innerW * 0.18, 1.03, -0.14]} material={getToonMaterial("#facc15")}>
                <cylinderGeometry args={[0.08, 0.12, 0.1, 10]} />
              </mesh>
              <mesh position={[innerW * 0.16, 1.12, -0.24]} castShadow material={getToonMaterial("#1e293b")}>
                <boxGeometry args={[0.38, 0.26, 0.06]} />
              </mesh>
              {/* Concierge receptionist behind desk */}
              <group position={[0, 0.12, -0.58]}>
                <mesh position={[0, 0.78, 0]} castShadow material={getToonMaterial("#991b1b")}>
                  <cylinderGeometry args={[0.16, 0.2, 0.52, 8]} />
                </mesh>
                <mesh position={[0, 1.18, 0]} castShadow material={getToonMaterial("#fde2c4")}>
                  <sphereGeometry args={[0.17, 10, 10]} />
                </mesh>
                <mesh position={[0, 1.33, 0]} material={getToonMaterial("#facc15")}>
                  <cylinderGeometry args={[0.15, 0.16, 0.1, 10]} />
                </mesh>
              </group>
              {/* Back wall key-cubby board */}
              <mesh position={[0, 1.4, -innerD * 0.44]} material={getToonMaterial("#451a03")}>
                <boxGeometry args={[innerW * 0.66, 0.72, 0.08]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {[-0.22, 0, 0.22].map((kx, idx) => (
                <mesh
                  key={`key-${idx}`}
                  position={[innerW * kx, 1.44, -innerD * 0.39]}
                  material={getToonMaterial("#facc15")}
                >
                  <boxGeometry args={[0.26, 0.16, 0.04]} />
                </mesh>
              ))}
            </group>
          )}

          {/* SINGLE HOTEL ROOM (2x1, 1 guest): cozy twin single bed, bedside lamp, desk & luggage */}
          {room.type === "hotel_single" && (
            <group>
              <mesh position={[0, 0.13, 0.06]} material={getToonMaterial("#9333ea")}>
                <boxGeometry args={[innerW * 0.76, 0.02, innerD * 0.62]} />
              </mesh>
              {/* Single bed */}
              <group position={[-innerW * 0.16, 0.12, -0.05]}>
                <mesh position={[0, 0.18, 0]} castShadow material={getToonMaterial("#581c87")}>
                  <boxGeometry args={[1.48, 0.26, 1.02]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0.04, 0.34, 0]} castShadow material={getToonMaterial("#c084fc")}>
                  <boxGeometry args={[1.34, 0.18, 0.94]} />
                </mesh>
                <mesh position={[0.42, 0.44, 0]} material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[0.42, 0.05, 0.96]} />
                </mesh>
                <mesh position={[-0.72, 0.56, 0]} castShadow material={getToonMaterial("#581c87")}>
                  <boxGeometry args={[0.14, 0.82, 1.08]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[-0.44, 0.48, 0]} castShadow material={getToonMaterial("#fffbeb")}>
                  <boxGeometry args={[0.36, 0.16, 0.58]} />
                </mesh>
              </group>
              {/* Compact nightstand & warm lamp */}
              <group position={[innerW * 0.3, 0.12, -0.22]}>
                <mesh position={[0, 0.24, 0]} castShadow material={getToonMaterial("#78350f")}>
                  <boxGeometry args={[0.44, 0.44, 0.44]} />
                </mesh>
                <mesh position={[0, 0.62, 0]}>
                  <coneGeometry args={[0.18, 0.22, 10]} />
                  <meshStandardMaterial
                    color="#fef08a"
                    emissive="#fbbf24"
                    emissiveIntensity={0.45 + nightGlow * 1.15}
                  />
                </mesh>
              </group>
              {/* Dirty / Infested clutter on Single Hotel */}
              {(room.cleanliness === "dirty" || room.cleanliness === "infested") && (
                <group>
                  <mesh
                    position={[-innerW * 0.1, 0.56, 0]}
                    rotation={[0.25, 0.5, -0.2]}
                    material={getToonMaterial(room.cleanliness === "infested" ? "#713f12" : "#a855f7")}
                  >
                    <dodecahedronGeometry args={[0.28, 0]} />
                  </mesh>
                  <mesh
                    position={[innerW * 0.16, 0.22, 0.26]}
                    material={getToonMaterial("#e2e8f0")}
                  >
                    <dodecahedronGeometry args={[0.18, 0]} />
                  </mesh>
                  {room.cleanliness === "infested" && (
                    <group>
                      <mesh position={[0, 0.16, 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.52, 10]} />
                        <meshBasicMaterial color="#3f6212" transparent opacity={0.55} />
                      </mesh>
                      {PEST_ORBITS.map((_, idx) => (
                        <mesh
                          key={`pest-s-${idx}`}
                          ref={(el) => {
                            pestRefs.current[idx] = el;
                          }}
                          geometry={PEST_BUG_GEOM}
                          position={[0, 0.85, 0]}
                          material={getToonMaterial(idx % 2 === 0 ? "#166534" : "#4d7c0f")}
                        />
                      ))}
                    </group>
                  )}
                </group>
              )}
            </group>
          )}

          {/* DOUBLE HOTEL SUITE (2x2, 4 guests): twin double beds side-by-side, warm shared nightstand lamp, luggage rack & carpet! */}
          {room.type === "hotel" && (
            <group>
              {/* Cozy patterned royal purple & gold carpet */}
              <mesh position={[0, 0.13, 0.08]} material={getToonMaterial("#7e22ce")}>
                <boxGeometry args={[innerW * 0.8, 0.02, innerD * 0.72]} />
              </mesh>
              <mesh position={[0, 0.142, 0.08]} material={getToonMaterial("#fde047")}>
                <boxGeometry args={[innerW * 0.66, 0.015, innerD * 0.56]} />
              </mesh>
              <mesh position={[0, 0.148, 0.08]} material={getToonMaterial("#a855f7")}>
                <boxGeometry args={[innerW * 0.54, 0.014, innerD * 0.44]} />
              </mesh>

              {/* Twin Double Beds for 4 Guests */}
              {[-innerW * 0.24, innerW * 0.24].map((bx, bIdx) => (
                <group key={`dbed-${bIdx}`} position={[bx, 0.12, -innerD * 0.1]}>
                  <mesh position={[0, 0.18, 0]} castShadow material={getToonMaterial("#581c87")}>
                    <boxGeometry args={[1.18, 0.28, 1.82]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0, 0.36, 0.06]} castShadow material={getToonMaterial("#9333ea")}>
                    <boxGeometry args={[1.1, 0.22, 1.66]} />
                  </mesh>
                  <mesh position={[0, 0.48, 0.54]} material={getToonMaterial("#facc15")}>
                    <boxGeometry args={[1.12, 0.06, 0.42]} />
                  </mesh>
                  <mesh position={[0, 0.62, -0.88]} castShadow material={getToonMaterial("#581c87")}>
                    <boxGeometry args={[1.24, 0.92, 0.14]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0, 1.09, -0.88]} material={getToonMaterial("#facc15")}>
                    <boxGeometry args={[1.28, 0.07, 0.18]} />
                  </mesh>
                  {[-0.26, 0.26].map((px, idx) => (
                    <mesh
                      key={idx}
                      position={[px, 0.52, -0.6]}
                      castShadow
                      material={getToonMaterial("#fffbeb")}
                    >
                      <boxGeometry args={[0.46, 0.16, 0.36]} />
                    </mesh>
                  ))}
                </group>
              ))}

              {/* Central nightstand & glowing warm bedside lamp */}
              <group position={[0, 0.12, -innerD * 0.32]}>
                <mesh position={[0, 0.26, 0]} castShadow material={getToonMaterial("#78350f")}>
                  <boxGeometry args={[0.42, 0.46, 0.42]} />
                </mesh>
                <mesh position={[0, 0.58, 0]} material={getToonMaterial("#f59e0b")}>
                  <cylinderGeometry args={[0.05, 0.08, 0.22, 8]} />
                </mesh>
                <mesh position={[0, 0.78, 0]}>
                  <coneGeometry args={[0.2, 0.24, 10]} />
                  <meshStandardMaterial
                    color="#fef08a"
                    emissive="#fbbf24"
                    emissiveIntensity={0.45 + nightGlow * 1.15}
                  />
                </mesh>
              </group>

              {/* Luggage rack + cute suitcase at foot */}
              <group position={[0, 0.12, innerD * 0.3]}>
                <mesh position={[0, 0.16, 0]} castShadow material={getToonMaterial("#b45309")}>
                  <boxGeometry args={[0.74, 0.08, 0.48]} />
                </mesh>
                <mesh position={[0, 0.32, 0]} castShadow material={getToonMaterial("#fb7185")}>
                  <boxGeometry args={[0.58, 0.24, 0.38]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.45, 0]} material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[0.18, 0.06, 0.08]} />
                </mesh>
              </group>

              {/* Dirty / Infested Hotel Messy Clutter & Wrinkled Blanket Props */}
              {(room.cleanliness === "dirty" || room.cleanliness === "infested") && (
                <group>
                  <mesh
                    position={[-innerW * 0.16, 0.64, -innerD * 0.05]}
                    rotation={[0.28, 0.45, -0.22]}
                    castShadow
                    material={getToonMaterial(room.cleanliness === "infested" ? "#713f12" : "#a855f7")}
                  >
                    <dodecahedronGeometry args={[0.34, 0]} />
                  </mesh>
                  <mesh
                    position={[innerW * 0.18, 0.6, -innerD * 0.12]}
                    rotation={[0.15, -0.6, 0.35]}
                    material={getToonMaterial("#fde68a")}
                  >
                    <boxGeometry args={[0.52, 0.16, 0.32]} />
                  </mesh>
                  <mesh
                    position={[-innerW * 0.28, 0.24, innerD * 0.24]}
                    rotation={[0.2, 0.7, 0.15]}
                    material={getToonMaterial("#e2e8f0")}
                  >
                    <dodecahedronGeometry args={[0.22, 0]} />
                  </mesh>
                  <mesh
                    position={[innerW * 0.12, 0.22, innerD * 0.28]}
                    rotation={[0, 0.4, 0.25]}
                    material={getToonMaterial("#fca5a5")}
                  >
                    <boxGeometry args={[0.36, 0.12, 0.28]} />
                  </mesh>
                  {room.cleanliness === "infested" && (
                    <group>
                      <mesh position={[0, 0.16, 0.14]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.72, 12]} />
                        <meshBasicMaterial color="#3f6212" transparent opacity={0.55} />
                      </mesh>
                      {PEST_ORBITS.map((_, idx) => (
                        <mesh
                          key={`pest-${idx}`}
                          ref={(el) => {
                            pestRefs.current[idx] = el;
                          }}
                          geometry={PEST_BUG_GEOM}
                          position={[0, 0.9, 0]}
                          material={getToonMaterial(idx % 2 === 0 ? "#166534" : "#4d7c0f")}
                        />
                      ))}
                    </group>
                  )}
                </group>
              )}
            </group>
          )}

          {/* HOTEL GYM (2x2): rubber fitness mats, twin treadmills, weight bench & dumbbell rack */}
          {room.type === "gym" && (
            <group>
              <mesh position={[0, 0.13, 0]} material={getToonMaterial("#334155")}>
                <boxGeometry args={[innerW * 0.84, 0.02, innerD * 0.78]} />
              </mesh>
              {/* Twin Treadmills */}
              {[-innerW * 0.24, innerW * 0.08].map((tx, idx) => (
                <group key={`tread-${idx}`} position={[tx, 0.14, -innerD * 0.14]}>
                  <mesh position={[0, 0.1, 0.14]} castShadow material={getToonMaterial("#1e293b")}>
                    <boxGeometry args={[0.62, 0.14, 1.32]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0, 0.56, -0.44]} rotation={[0.25, 0, 0]} castShadow material={getToonMaterial("#10b981")}>
                    <boxGeometry args={[0.62, 0.88, 0.1]} />
                  </mesh>
                  <mesh position={[0, 0.98, -0.34]} material={getToonMaterial("#0f172a")}>
                    <boxGeometry args={[0.56, 0.24, 0.26]} />
                  </mesh>
                </group>
              ))}
              {/* Dumbbell rack + bright yoga mat */}
              <group position={[innerW * 0.32, 0.14, innerD * 0.05]}>
                <mesh position={[0, 0.42, 0]} castShadow material={getToonMaterial("#475569")}>
                  <boxGeometry args={[0.42, 0.72, 1.24]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {[-0.36, 0, 0.36].map((dz, idx) => (
                  <mesh key={`db-${idx}`} position={[0, 0.82, dz]} material={getToonMaterial("#06b6d4")}>
                    <cylinderGeometry args={[0.1, 0.1, 0.34, 8]} />
                  </mesh>
                ))}
              </group>
              <mesh position={[-innerW * 0.14, 0.15, innerD * 0.28]} material={getToonMaterial("#2dd4bf")}>
                <boxGeometry args={[1.38, 0.03, 0.58]} />
              </mesh>
            </group>
          )}

          {/* SWIMMING POOL (3x2): sparkling turquoise tiled pool, lane dividers, diving board & poolside loungers */}
          {room.type === "pool" && (
            <group>
              {/* White pool coping rim */}
              <mesh position={[-innerW * 0.08, 0.15, 0]} material={getToonMaterial("#f8fafc")}>
                <boxGeometry args={[innerW * 0.68, 0.08, innerD * 0.78]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {/* Glowing turquoise pool water */}
              <mesh position={[-innerW * 0.08, 0.2, 0]}>
                <boxGeometry args={[innerW * 0.6, 0.04, innerD * 0.66]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#0284c7"
                  emissiveIntensity={0.35 + nightGlow * 0.4}
                  roughness={0.18}
                />
              </mesh>
              {/* Floating red/white swim lane buoy line */}
              <mesh position={[-innerW * 0.08, 0.24, 0]} material={getToonMaterial("#f43f5e")}>
                <boxGeometry args={[innerW * 0.58, 0.05, 0.08]} />
              </mesh>
              {/* Cute pink inflatable swim ring */}
              <mesh position={[-innerW * 0.18, 0.26, innerD * 0.14]} rotation={[Math.PI / 2, 0, 0]} material={getToonMaterial("#fb7185")}>
                <torusGeometry args={[0.24, 0.08, 8, 14]} />
              </mesh>
              {/* Poolside deck chairs & sun umbrella */}
              {[ -innerD * 0.2, innerD * 0.2 ].map((lz, idx) => (
                <group key={`lounger-${idx}`} position={[innerW * 0.36, 0.14, lz]}>
                  <mesh position={[0, 0.16, 0]} castShadow material={getToonMaterial("#fef08a")}>
                    <boxGeometry args={[0.92, 0.14, 0.5]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0.32, 0.34, 0]} rotation={[0, 0, 0.5]} material={getToonMaterial("#38bdf8")}>
                    <boxGeometry args={[0.34, 0.1, 0.46]} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {/* CONFERENCE HALL (3x2): grand oval boardroom table, chairs, speaker podium & big presentation screen */}
          {room.type === "conference" && (
            <group>
              {/* Navy executive carpet */}
              <mesh position={[0, 0.13, 0]} material={getToonMaterial("#1e3a8a")}>
                <boxGeometry args={[innerW * 0.84, 0.02, innerD * 0.74]} />
              </mesh>
              {/* Wide polished conference table */}
              <mesh position={[innerW * 0.06, 0.56, 0]} castShadow material={getToonMaterial("#92400e")}>
                <boxGeometry args={[innerW * 0.54, 0.1, innerD * 0.42]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {[-0.2, 0.2].map((lx, idx) => (
                <mesh key={`cleg-${idx}`} position={[innerW * (0.06 + lx), 0.32, 0]} material={getToonMaterial("#451a03")}>
                  <boxGeometry args={[0.22, 0.42, innerD * 0.28]} />
                </mesh>
              ))}
              {/* Surrounding chairs */}
              {[-0.18, 0.06, 0.3].map((cx, idx) => (
                <group key={`chair-row-${idx}`}>
                  <mesh position={[innerW * cx, 0.42, -innerD * 0.3]} castShadow material={getToonMaterial("#3b82f6")}>
                    <boxGeometry args={[0.42, 0.48, 0.38]} />
                  </mesh>
                  <mesh position={[innerW * cx, 0.42, innerD * 0.3]} castShadow material={getToonMaterial("#3b82f6")}>
                    <boxGeometry args={[0.42, 0.48, 0.38]} />
                  </mesh>
                </group>
              ))}
              {/* Presenter podium & illuminated projection screen on left wall */}
              <mesh position={[-innerW * 0.34, 0.62, 0]} castShadow material={getToonMaterial("#1e293b")}>
                <boxGeometry args={[0.46, 0.96, 0.58]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[-innerW * 0.44, 1.38, 0]}>
                <boxGeometry args={[0.08, 1.04, innerD * 0.58]} />
                <meshStandardMaterial
                  color="#e0f2fe"
                  emissive="#38bdf8"
                  emissiveIntensity={0.45 + nightGlow * 0.65}
                />
              </mesh>
            </group>
          )}

          {/* HOTEL RESTAURANT (3x2): French Bistro / Teppanyaki Lounge / Brick-Oven Trattoria / Sky Steakhouse by variant */}
          {room.type === "hotel_restaurant" && <RestaurantInterior W={innerW} D={innerD} H={backWallH} variant={room.variant} glow={nightGlow} lit={!lightsOff} sh={shade} />}

          {/* INDOOR SKI SLOPE (3x2x2): snow run from the upper floor, slalom gates, pines & alpine chalet */}
          {room.type === "ski" && (
            <SkiInterior W={innerW} D={innerD} H={backWallH} glow={nightGlow} lit={!lightsOff} sh={shade} />
          )}

          {/* SKY CINEMA (3x2): stepped red velvet seating rows, animated glowing widescreen, red carpet aisle & popcorn stand! */}
          {room.type === "cinema" && (
            <group>
              {/* Red velvet center carpet aisle */}
              <mesh position={[0, 0.135, 0.1]} material={getToonMaterial("#e11d48")}>
                <boxGeometry args={[0.88, 0.025, innerD - 0.55]} />
              </mesh>
              {/* Tiny golden aisle guide lights */}
              {[-0.48, 0.48].map((ax, i) =>
                [-0.7, 0.15, 0.95].map((az, j) => (
                  <mesh key={`${i}-${j}`} position={[ax, 0.16, az]}>
                    <boxGeometry args={[0.08, 0.04, 0.14]} />
                    <meshStandardMaterial
                      color="#fef08a"
                      emissive="#facc15"
                      emissiveIntensity={0.85 + nightGlow * 0.65}
                    />
                  </mesh>
                )),
              )}

              {/* Big glowing widescreen cinema screen on back wall */}
              <group position={[0, backWallH * 0.54, -innerD / 2 + 0.22]}>
                <mesh material={getToonMaterial("#0f172a")} castShadow>
                  <boxGeometry args={[innerW * 0.84, backWallH * 0.62, 0.12]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0, 0.07]}>
                  <boxGeometry args={[innerW * 0.78, backWallH * 0.52, 0.04]} />
                  <meshStandardMaterial
                    ref={cinemaScreenMatRef}
                    color="#7dd3fc"
                    emissive="#38bdf8"
                    emissiveIntensity={0.85}
                  />
                </mesh>
              </group>

              {/* Stepped red velvet theater seating rows (left & right of center aisle) */}
              {[0, 1].map((tier) => {
                const rz = -0.15 + tier * 0.86;
                const riserH = 0.16 + tier * 0.2;
                return (
                  <group key={tier} position={[0, 0.12, rz]}>
                    {[-1, 1].map((side) => (
                      <group key={side} position={[side * (innerW * 0.28), 0, 0]}>
                        {/* Stepped riser platform */}
                        <mesh
                          position={[0, riserH / 2, 0]}
                          castShadow
                          material={getToonMaterial("#4c0519")}
                        >
                          <boxGeometry args={[innerW * 0.34, riserH, 0.72]} />
                        </mesh>
                        {/* 3 plush red velvet seats per side */}
                        {[-0.64, 0, 0.64].map((sx, seatIdx) => (
                          <group key={seatIdx} position={[sx, riserH, 0]}>
                            <mesh
                              position={[0, 0.14, 0]}
                              castShadow
                              material={getToonMaterial("#e11d48")}
                            >
                              <boxGeometry args={[0.48, 0.22, 0.42]} />
                            </mesh>
                            <mesh
                              position={[0, 0.34, 0.16]}
                              castShadow
                              material={getToonMaterial("#be123c")}
                            >
                              <boxGeometry args={[0.48, 0.38, 0.12]} />
                            </mesh>
                          </group>
                        ))}
                      </group>
                    ))}
                  </group>
                );
              })}

              {/* Cute cartoon popcorn stand near front-left entrance */}
              <group position={[-innerW * 0.38, 0.12, innerD * 0.26]}>
                <mesh position={[0, 0.32, 0]} castShadow material={getToonMaterial("#ef4444")}>
                  <boxGeometry args={[0.56, 0.62, 0.48]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.32, 0.25]} material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[0.18, 0.58, 0.02]} />
                </mesh>
                {/* Glass popcorn case */}
                <mesh position={[0, 0.8, 0]}>
                  <boxGeometry args={[0.48, 0.38, 0.42]} />
                  <meshStandardMaterial
                    color="#fef9c3"
                    transparent
                    opacity={0.45}
                  />
                </mesh>
                {/* Golden popcorn mound inside */}
                <mesh position={[0, 0.72, 0]} material={getToonMaterial("#fde047")}>
                  <dodecahedronGeometry args={[0.18, 0]} />
                </mesh>
                {/* Glowing red/gold marquee top */}
                <mesh position={[0, 1.04, 0]}>
                  <boxGeometry args={[0.58, 0.12, 0.5]} />
                  <meshStandardMaterial
                    color="#facc15"
                    emissive="#f59e0b"
                    emissiveIntensity={0.6 + nightGlow * 0.7}
                  />
                </mesh>
              </group>
            </group>
          )}

          {/* ARCADE SHOP (2x2): neon retro cabinets, glowing claw machine, prize booth & star carpet */}
          {room.type === "arcade" && (
            <group>
              <mesh position={[0, 0.132, 0]} material={getToonMaterial("#312e81")}>
                <boxGeometry args={[innerW * 0.86, 0.02, innerD * 0.78]} />
              </mesh>
              {/* Row of 3 glowing retro arcade cabinets along back wall */}
              {[-innerW * 0.28, 0, innerW * 0.28].map((ax, idx) => (
                <group key={`arc-${idx}`} position={[ax, 0.12, -innerD * 0.28]}>
                  <mesh position={[0, 0.62, 0]} castShadow material={getToonMaterial(["#ec4899", "#06b6d4", "#a855f7"][idx])}>
                    <boxGeometry args={[0.62, 1.24, 0.54]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0, 0.84, 0.28]}>
                    <boxGeometry args={[0.48, 0.38, 0.04]} />
                    <meshStandardMaterial
                      color={["#38bdf8", "#f472b6", "#facc15"][idx]}
                      emissive={["#0ea5e9", "#ec4899", "#f59e0b"][idx]}
                      emissiveIntensity={0.65 + nightGlow * 0.9}
                    />
                  </mesh>
                  <mesh position={[0, 0.5, 0.34]} material={getToonMaterial("#1e293b")}>
                    <boxGeometry args={[0.52, 0.1, 0.18]} />
                  </mesh>
                </group>
              ))}
              {/* Glowing Pink Claw Machine on right */}
              <group position={[innerW * 0.28, 0.12, innerD * 0.2]}>
                <mesh position={[0, 0.34, 0]} castShadow material={getToonMaterial("#db2777")}>
                  <boxGeometry args={[0.64, 0.64, 0.64]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.88, 0]}>
                  <boxGeometry args={[0.58, 0.46, 0.58]} />
                  <meshStandardMaterial color="#f5d0fe" transparent opacity={0.45} />
                </mesh>
                <mesh position={[0, 1.16, 0]}>
                  <boxGeometry args={[0.66, 0.12, 0.66]} />
                  <meshStandardMaterial color="#f472b6" emissive="#ec4899" emissiveIntensity={0.55 + nightGlow * 0.8} />
                </mesh>
              </group>
              {/* Prize counter on left */}
              <mesh position={[-innerW * 0.26, 0.44, innerD * 0.22]} castShadow material={getToonMaterial("#06b6d4")}>
                <boxGeometry args={[0.92, 0.64, 0.46]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
            </group>
          )}

          {/* INDOOR SPORT CENTER (3x2x2 double-height): maple basketball court, twin hoops, scoreboard & bleachers */}
          {room.type === "sport_center" && (
            <group>
              {/* Polished maple court & white court lines */}
              <mesh position={[0, 0.132, 0]} material={getToonMaterial("#f59e0b")}>
                <boxGeometry args={[innerW * 0.88, 0.02, innerD * 0.78]} />
              </mesh>
              <mesh position={[0, 0.145, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.52, 0.62, 20]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
              <mesh position={[0, 0.146, 0]} material={getToonMaterial("#ffffff")}>
                <boxGeometry args={[0.08, 0.01, innerD * 0.74]} />
              </mesh>
              {/* Twin tall Basketball Hoops on Left & Right ends */}
              {[-innerW * 0.4, innerW * 0.4].map((hx, idx) => {
                const dir = idx === 0 ? 1 : -1;
                return (
                  <group key={`hoop-${idx}`} position={[hx, 0.12, 0]}>
                    <mesh position={[0, 1.3, 0]} castShadow material={getToonMaterial("#334155")}>
                      <boxGeometry args={[0.14, 2.55, 0.14]} />
                    </mesh>
                    <mesh position={[dir * 0.18, 2.38, 0]} castShadow material={getToonMaterial("#f8fafc")}>
                      <boxGeometry args={[0.08, 0.78, 1.1]} />
                      <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                    </mesh>
                    <mesh position={[dir * 0.42, 2.18, 0]} rotation={[Math.PI / 2, 0, 0]} material={getToonMaterial("#ea580c")}>
                      <torusGeometry args={[0.2, 0.035, 8, 14]} />
                    </mesh>
                  </group>
                );
              })}
              {/* Elevated Glowing Digital Scoreboard on tall back wall */}
              <mesh position={[0, Math.min(backWallH * 0.76, 3.2), -innerD / 2 + 0.2]}>
                <boxGeometry args={[1.9, 0.68, 0.12]} />
                <meshStandardMaterial
                  color="#0f172a"
                  emissive="#ef4444"
                  emissiveIntensity={0.45 + nightGlow * 0.85}
                />
              </mesh>
              {/* Tiered Spectator Bleachers along back wall */}
              {[0, 1].map((rowIdx) => (
                <mesh
                  key={`bleach-${rowIdx}`}
                  position={[0, 0.32 + rowIdx * 0.28, -innerD * 0.34 - rowIdx * 0.24]}
                  castShadow
                  material={getToonMaterial(rowIdx === 0 ? "#2563eb" : "#1d4ed8")}
                >
                  <boxGeometry args={[innerW * 0.64, 0.22, 0.28]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
              ))}
            </group>
          )}

          {/* KID CENTER (2x2): pastel foam mats, rainbow ball pit, yellow slide, play blocks & parent bench */}
          {room.type === "kid_center" && (
            <group>
              {/* Colorful interlocking play mats */}
              <mesh position={[-innerW * 0.2, 0.132, -innerD * 0.12]} material={getToonMaterial("#93c5fd")}>
                <boxGeometry args={[innerW * 0.42, 0.02, innerD * 0.44]} />
              </mesh>
              <mesh position={[innerW * 0.2, 0.132, -innerD * 0.12]} material={getToonMaterial("#fda4af")}>
                <boxGeometry args={[innerW * 0.42, 0.02, innerD * 0.44]} />
              </mesh>
              <mesh position={[0, 0.132, innerD * 0.2]} material={getToonMaterial("#86efac")}>
                <boxGeometry args={[innerW * 0.82, 0.02, innerD * 0.32]} />
              </mesh>
              {/* Rainbow Ball Pit (back-left) */}
              <group position={[-innerW * 0.2, 0.12, -innerD * 0.14]}>
                <mesh position={[0, 0.24, 0]} castShadow material={getToonMaterial("#fb7185")}>
                  <boxGeometry args={[1.38, 0.44, 1.24]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {[
                  [-0.36, 0.46, -0.22, "#ef4444"],
                  [0, 0.48, -0.18, "#38bdf8"],
                  [0.34, 0.46, -0.2, "#facc15"],
                  [-0.26, 0.48, 0.22, "#4ade80"],
                  [0.14, 0.47, 0.24, "#c084fc"],
                  [0.38, 0.46, 0.12, "#fb923c"],
                ].map(([bx, by, bz, col], idx) => (
                  <mesh key={`ball-${idx}`} position={[bx as number, by as number, bz as number]} material={getToonMaterial(col as string)}>
                    <sphereGeometry args={[0.16, 8, 8]} />
                  </mesh>
                ))}
              </group>
              {/* Cute Yellow Playground Slide (back-right) */}
              <group position={[innerW * 0.24, 0.12, -innerD * 0.12]}>
                <mesh position={[0, 0.46, -0.28]} castShadow material={getToonMaterial("#38bdf8")}>
                  <boxGeometry args={[0.58, 0.88, 0.46]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.42, 0.26]} rotation={[0.68, 0, 0]} castShadow material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[0.48, 0.1, 1.05]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
              </group>
              {/* Giant Cartoon Alphabet Play Blocks & Parent Bench */}
              <mesh position={[-innerW * 0.26, 0.28, innerD * 0.26]} castShadow material={getToonMaterial("#f43f5e")}>
                <boxGeometry args={[0.32, 0.32, 0.32]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[-innerW * 0.12, 0.28, innerD * 0.29]} castShadow material={getToonMaterial("#38bdf8")}>
                <boxGeometry args={[0.32, 0.32, 0.32]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[innerW * 0.2, 0.28, innerD * 0.26]} castShadow material={getToonMaterial("#d97706")}>
                <boxGeometry args={[0.96, 0.26, 0.36]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
            </group>
          )}

          {/* HOUSEKEEPING (2x1): linen storage racks stacked with white & pink towels, blue laundry hamper & wheeled cleaning cart! */}
          {room.type === "housekeeping" && (
            <group>
              {/* Pastel lavender center runner mat */}
              <mesh position={[0, 0.132, 0.12]} material={getToonMaterial("#f0abfc")}>
                <boxGeometry args={[innerW * 0.74, 0.016, innerD * 0.44]} />
              </mesh>

              {/* Linen Storage Rack Shelves (back-left) stacked with white & pink towel bundles */}
              <group position={[-innerW * 0.26, 0.12, -innerD * 0.24]}>
                {/* 4 upright violet-slate rack posts */}
                {[
                  [-0.64, -0.2],
                  [0.64, -0.2],
                  [-0.64, 0.2],
                  [0.64, 0.2],
                ].map(([px, pz], idx) => (
                  <mesh
                    key={`post-${idx}`}
                    position={[px, 0.62, pz]}
                    castShadow
                    material={getToonMaterial("#701a75")}
                  >
                    <boxGeometry args={[0.06, 1.24, 0.06]} />
                  </mesh>
                ))}
                {/* 3 horizontal rack shelves + neat stacked white & pink towel bundles */}
                {[0.24, 0.64, 1.04].map((sy, sIdx) => (
                  <group key={`shelf-${sIdx}`} position={[0, sy, 0]}>
                    <mesh castShadow material={getToonMaterial("#e9d5ff")}>
                      <boxGeometry args={[1.36, 0.05, 0.46]} />
                      <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                    </mesh>
                    {[-0.42, 0, 0.42].map((tx, tIdx) => (
                      <group key={`towel-${tIdx}`} position={[tx, 0.08, 0]}>
                        <mesh
                          position={[0, 0, 0]}
                          castShadow
                          material={getToonMaterial((sIdx + tIdx) % 2 === 0 ? "#ffffff" : "#f472b6")}
                        >
                          <boxGeometry args={[0.32, 0.1, 0.34]} />
                        </mesh>
                        <mesh
                          position={[0, 0.11, 0]}
                          castShadow
                          material={getToonMaterial((sIdx + tIdx) % 2 === 0 ? "#fbcfe8" : "#ffffff")}
                        >
                          <boxGeometry args={[0.3, 0.09, 0.32]} />
                        </mesh>
                      </group>
                    ))}
                  </group>
                ))}
              </group>

              {/* Blue Laundry Hamper Basket (back-right) overflowing with fluffy white linens */}
              <group position={[innerW * 0.33, 0.12, -innerD * 0.2]}>
                <mesh position={[0, 0.28, 0]} castShadow material={getToonMaterial("#0284c7")}>
                  <cylinderGeometry args={[0.33, 0.25, 0.54, 10]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.54, 0]} material={getToonMaterial("#38bdf8")}>
                  <cylinderGeometry args={[0.35, 0.35, 0.07, 10]} />
                </mesh>
                {/* Overflowing white & pink linen mounds */}
                <mesh position={[-0.08, 0.64, 0.04]} castShadow material={getToonMaterial("#ffffff")}>
                  <dodecahedronGeometry args={[0.18, 0]} />
                </mesh>
                <mesh position={[0.12, 0.62, -0.05]} castShadow material={getToonMaterial("#fbcfe8")}>
                  <dodecahedronGeometry args={[0.15, 0]} />
                </mesh>
              </group>

              {/* Cute Wheeled Housekeeping Service Cart (center-right) */}
              <group position={[innerW * 0.08, 0.12, innerD * 0.12]}>
                {/* 4 little caster wheels */}
                {[
                  [-0.32, -0.18],
                  [0.32, -0.18],
                  [-0.32, 0.18],
                  [0.32, 0.18],
                ].map(([wx, wz], idx) => (
                  <mesh
                    key={`cw-${idx}`}
                    position={[wx, 0.06, wz]}
                    rotation={[Math.PI / 2, 0, 0]}
                    material={getToonMaterial("#1e293b")}
                  >
                    <cylinderGeometry args={[0.06, 0.06, 0.05, 8]} />
                  </mesh>
                ))}
                {/* Magenta trolley body */}
                <mesh position={[0, 0.36, 0]} castShadow material={getToonMaterial("#c026d3")}>
                  <boxGeometry args={[0.78, 0.5, 0.46]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Crisp white top tray */}
                <mesh position={[0, 0.64, 0]} material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[0.84, 0.06, 0.5]} />
                </mesh>
                {/* Push handle */}
                <mesh position={[-0.44, 0.66, 0]} material={getToonMaterial("#94a3b8")}>
                  <boxGeometry args={[0.06, 0.18, 0.44]} />
                </mesh>
                {/* Stacked towels + yellow spray bottle on cart */}
                <mesh position={[-0.14, 0.74, 0]} castShadow material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[0.32, 0.14, 0.34]} />
                </mesh>
                <mesh position={[0.2, 0.77, 0.04]} castShadow material={getToonMaterial("#facc15")}>
                  <cylinderGeometry args={[0.07, 0.08, 0.2, 8]} />
                </mesh>
                {/* Mop leaning cleanly on right side of cart */}
                <mesh
                  position={[0.45, 0.52, -0.1]}
                  rotation={[0, 0, -0.12]}
                  material={getToonMaterial("#92400e")}
                >
                  <cylinderGeometry args={[0.025, 0.025, 0.96, 6]} />
                </mesh>
                <mesh position={[0.4, 0.08, -0.1]} material={getToonMaterial("#38bdf8")}>
                  <dodecahedronGeometry args={[0.13, 0]} />
                </mesh>
              </group>
            </group>
          )}

          {/* MEDICAL CENTER (2x2): clinical floor, glowing Red Cross emblem, exam bed with mint blanket, ECG monitor & medicine cabinet! */}
          {room.type === "medical" && (
            <group>
              {/* Clean clinical mint floor border inlay */}
              <mesh position={[0, 0.132, 0.05]} material={getToonMaterial("#a7f3d0")}>
                <boxGeometry args={[innerW * 0.78, 0.014, innerD * 0.74]} />
              </mesh>
              <mesh position={[0, 0.14, 0.05]} material={getToonMaterial("#f8fafc")}>
                <boxGeometry args={[innerW * 0.66, 0.014, innerD * 0.62]} />
              </mesh>

              {/* Bold Glowing Red Cross Emblem mounted on back wall */}
              <group position={[0, backWallH * 0.62, -innerD / 2 + 0.2]}>
                <mesh castShadow material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[1.08, 0.92, 0.08]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0, 0.06]}>
                  <boxGeometry args={[0.24, 0.66, 0.05]} />
                  <meshStandardMaterial
                    color="#ef4444"
                    emissive="#dc2626"
                    emissiveIntensity={0.7 + nightGlow * 0.7}
                  />
                </mesh>
                <mesh position={[0, 0, 0.06]}>
                  <boxGeometry args={[0.66, 0.24, 0.05]} />
                  <meshStandardMaterial
                    color="#ef4444"
                    emissive="#dc2626"
                    emissiveIntensity={0.7 + nightGlow * 0.7}
                  />
                </mesh>
              </group>

              {/* White Examination Bed with Mint Blanket (left-center) */}
              <group position={[-innerW * 0.18, 0.12, -innerD * 0.06]}>
                {/* 4 steel bed legs */}
                {[
                  [-0.5, -0.82],
                  [0.5, -0.82],
                  [-0.5, 0.82],
                  [0.5, 0.82],
                ].map(([lx, lz], idx) => (
                  <mesh key={`leg-${idx}`} position={[lx, 0.18, lz]} material={getToonMaterial("#94a3b8")}>
                    <cylinderGeometry args={[0.045, 0.045, 0.36, 6]} />
                  </mesh>
                ))}
                {/* White steel bed frame & mattress */}
                <mesh position={[0, 0.42, 0]} castShadow material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[1.22, 0.24, 1.92]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Fresh mint medical blanket */}
                <mesh position={[0, 0.56, 0.22]} castShadow material={getToonMaterial("#34d399")}>
                  <boxGeometry args={[1.18, 0.09, 1.32]} />
                </mesh>
                {/* Crisp white pillow */}
                <mesh position={[0, 0.58, -0.68]} castShadow material={getToonMaterial("#f8fafc")}>
                  <boxGeometry args={[0.88, 0.14, 0.36]} />
                </mesh>
                {/* Headboard rail */}
                <mesh position={[0, 0.68, -0.94]} material={getToonMaterial("#cbd5e1")}>
                  <boxGeometry args={[1.22, 0.42, 0.08]} />
                </mesh>
              </group>

              {/* Glowing Cyan Heart-Rate ECG Monitor Stand (beside bed) */}
              <group position={[innerW * 0.16, 0.12, -innerD * 0.22]}>
                <mesh position={[0, 0.05, 0]} material={getToonMaterial("#475569")}>
                  <cylinderGeometry args={[0.24, 0.28, 0.08, 8]} />
                </mesh>
                <mesh position={[0, 0.52, 0]} material={getToonMaterial("#94a3b8")}>
                  <cylinderGeometry args={[0.045, 0.055, 0.92, 8]} />
                </mesh>
                {/* Monitor bezel */}
                <mesh position={[0, 1.04, 0]} castShadow material={getToonMaterial("#0f172a")}>
                  <boxGeometry args={[0.64, 0.48, 0.14]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Pulsing glowing cyan ECG display */}
                <mesh position={[0, 1.04, 0.08]}>
                  <boxGeometry args={[0.52, 0.36, 0.03]} />
                  <meshStandardMaterial
                    ref={ecgMatRef}
                    color="#22d3ee"
                    emissive="#06b6d4"
                    emissiveIntensity={0.85}
                  />
                </mesh>
                {/* Crisp lime-green heartbeat pulse line */}
                <mesh position={[-0.1, 1.04, 0.1]}>
                  <boxGeometry args={[0.22, 0.03, 0.02]} />
                  <meshBasicMaterial color="#bbf7d0" />
                </mesh>
                <mesh position={[0.04, 1.09, 0.1]} rotation={[0, 0, 0.95]}>
                  <boxGeometry args={[0.16, 0.03, 0.02]} />
                  <meshBasicMaterial color="#bbf7d0" />
                </mesh>
                <mesh position={[0.14, 1.04, 0.1]}>
                  <boxGeometry args={[0.16, 0.03, 0.02]} />
                  <meshBasicMaterial color="#bbf7d0" />
                </mesh>
              </group>

              {/* First-Aid Medicine Cabinet (front-right) */}
              <group position={[innerW * 0.33, 0.12, innerD * 0.16]}>
                <mesh position={[0, 0.54, 0]} castShadow material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[0.62, 1.04, 0.72]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Tiny red cross emblem on cabinet front */}
                <mesh position={[-0.32, 0.72, 0]} material={getToonMaterial("#ef4444")}>
                  <boxGeometry args={[0.03, 0.24, 0.08]} />
                </mesh>
                <mesh position={[-0.32, 0.72, 0]} material={getToonMaterial("#ef4444")}>
                  <boxGeometry args={[0.03, 0.08, 0.24]} />
                </mesh>
                {/* Colorful medicine bottles & first-aid box on top */}
                <mesh position={[0, 1.15, -0.14]} castShadow material={getToonMaterial("#ef4444")}>
                  <boxGeometry args={[0.32, 0.16, 0.24]} />
                </mesh>
                <mesh position={[-0.08, 1.16, 0.16]} material={getToonMaterial("#14b8a6")}>
                  <cylinderGeometry args={[0.06, 0.06, 0.18, 8]} />
                </mesh>
                <mesh position={[0.1, 1.14, 0.18]} material={getToonMaterial("#38bdf8")}>
                  <cylinderGeometry args={[0.055, 0.055, 0.14, 8]} />
                </mesh>
              </group>
            </group>
          )}

          {/* 2-LEVEL SUBWAY STATION (4×10×2, B2–B1):
              - Lower Floor (B2): Full-length recessed railway track, 5-car animated express train, raised platform, glass platform screen doors (PSDs), benches, and twin escalators climbing to B1!
              - Upper Floor (B1): Grand Concourse mezzanine with central open atrium overlooking the train below, ticket turnstiles, ticket vending machines, info kiosk & wayfinding signs! */}
          {room.type === "metro" && (() => {
            const stationLen = Math.max(innerW, innerD);
            const stationWid = Math.min(innerW, innerD);
            const rotateAlongDepth = innerD > innerW;
            const showUpperConcourse = isDouble && !(cutawayEnabled && isActiveSlice);
            const isFullScale = stationLen >= TILE_SIZE * 6;
            const tieCount = isFullScale ? 26 : 12;
            const carOffsets = isFullScale ? [-7.2, -3.6, 0, 3.6, 7.2] : [-2.35, 0, 2.35];
            const carLen = isFullScale ? 3.25 : 2.12;
            const trackZ = -stationWid * 0.25;
            const platformZ = stationWid * 0.23;
            const platformW = stationWid * 0.5;
            const trackW = stationWid * 0.44;
            const concourseY = FLOOR_HEIGHT;
            const atriumHalfL = stationLen * 0.24;
            const sideDeckLen = Math.max(0.8, (stationLen - 0.32 - atriumHalfL * 2) / 2);
            const sideDeckX = atriumHalfL + sideDeckLen / 2;

            return (
              <group rotation={[0, rotateAlongDepth ? Math.PI / 2 : 0, 0]}>
                {/* ==================== LOWER FLOOR (B2): TRAIN & PLATFORM ==================== */}
                {/* Recessed dark track ballast trench along back (-Z) */}
                <mesh position={[0, 0.125, trackZ]} material={getToonMaterial("#0f172a")}>
                  <boxGeometry args={[stationLen - 0.28, 0.04, trackW]} />
                </mesh>
                {/* Wooden railway ties */}
                {Array.from({ length: tieCount }).map((_, idx) => {
                  const tx = ((idx - (tieCount - 1) / 2) / Math.max(1, tieCount - 1)) * (stationLen - 0.9);
                  return (
                    <mesh
                      key={`tie-${idx}`}
                      position={[tx, 0.155, trackZ]}
                      material={getToonMaterial("#78350f")}
                    >
                      <boxGeometry args={[0.24, 0.04, Math.min(1.5, trackW * 0.72)]} />
                    </mesh>
                  );
                })}
                {/* Twin gleaming steel rails */}
                {[trackZ - trackW * 0.2, trackZ + trackW * 0.2].map((rz, idx) => (
                  <mesh key={`rail-${idx}`} position={[0, 0.19, rz]} material={getToonMaterial("#cbd5e1")}>
                    <boxGeometry args={[stationLen - 0.32, 0.06, 0.09]} />
                  </mesh>
                ))}
                {/* Dark Subway Tunnel Portals with yellow hazard headers at BOTH ends */}
                {[-stationLen / 2 + 0.18, stationLen / 2 - 0.18].map((tx, idx) => (
                  <group key={`portal-${idx}`} position={[tx, 1.05, trackZ]}>
                    <mesh material={getToonMaterial("#020617")}>
                      <boxGeometry args={[0.1, 1.82, Math.min(2.6, trackW * 0.88)]} />
                    </mesh>
                    <mesh position={[0, 0.96, 0]} material={getToonMaterial("#facc15")}>
                      <boxGeometry args={[0.14, 0.14, Math.min(2.75, trackW * 0.94)]} />
                    </mesh>
                  </group>
                ))}

                {/* Raised B2 Boarding Platform with bold yellow tactile safety stripe */}
                <mesh
                  position={[0, 0.24, platformZ]}
                  receiveShadow
                  castShadow
                  material={getToonMaterial("#475569")}
                >
                  <boxGeometry args={[stationLen - 0.28, 0.26, platformW]} />
                </mesh>
                <mesh
                  position={[0, 0.376, platformZ - platformW / 2 + 0.22]}
                  material={getToonMaterial("#facc15")}
                >
                  <boxGeometry args={[stationLen - 0.34, 0.025, 0.26]} />
                </mesh>

                {/* Glass Platform Screen Doors (PSDs) along platform edge */}
                {carOffsets.map((px, idx) => (
                  <group key={`psd-${idx}`} position={[px, 0.37, platformZ - platformW / 2 + 0.08]}>
                    {/* Left & right vertical stainless pillars */}
                    {[-carLen * 0.44, carLen * 0.44].map((ox, pIdx) => (
                      <mesh
                        key={`p-${pIdx}`}
                        position={[ox, 0.72, 0]}
                        material={getToonMaterial("#94a3b8")}
                      >
                        <boxGeometry args={[0.12, 1.44, 0.1]} />
                      </mesh>
                    ))}
                    {/* Translucent glass safety panels */}
                    <mesh position={[0, 0.7, 0]}>
                      <boxGeometry args={[carLen * 0.8, 1.24, 0.04]} />
                      <meshStandardMaterial
                        color="#bae6fd"
                        transparent
                        opacity={0.34}
                        roughness={0.15}
                        metalness={0.3}
                      />
                    </mesh>
                    {/* Glowing overhead blue/emerald PSD header bar */}
                    <mesh position={[0, 1.44, 0]} material={getToonMaterial("#1e3a8a")}>
                      <boxGeometry args={[carLen * 0.96, 0.18, 0.14]} />
                    </mesh>
                    <mesh position={[0, 1.44, 0.08]}>
                      <boxGeometry args={[carLen * 0.72, 0.06, 0.02]} />
                      <meshStandardMaterial
                        color={(room.metroTrainTimer ?? 0) > 0 ? "#34d399" : "#38bdf8"}
                        emissive={(room.metroTrainTimer ?? 0) > 0 ? "#10b981" : "#0284c7"}
                        emissiveIntensity={0.9 + nightGlow * 0.45}
                      />
                    </mesh>
                  </group>
                ))}

                {/* Waiting benches along the B2 platform */}
                {(isFullScale ? [-7.2, -3.2, 3.2, 7.2] : [-1.8, 1.8]).map((bx, idx) => (
                  <group key={`bench-${idx}`} position={[bx, 0.37, platformZ + platformW * 0.24]}>
                    <mesh position={[0, 0.24, 0]} castShadow material={getToonMaterial("#1e40af")}>
                      <boxGeometry args={[1.6, 0.08, 0.48]} />
                      <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                    </mesh>
                    {[-0.62, 0.62].map((lx, lIdx) => (
                      <mesh key={`leg-${lIdx}`} position={[lx, 0.11, 0]} material={getToonMaterial("#94a3b8")}>
                        <boxGeometry args={[0.1, 0.22, 0.42]} />
                      </mesh>
                    ))}
                  </group>
                ))}

                {/* Illuminated METRO Back-Wall Signage along the B2 track wall */}
                {(isFullScale ? [-5.6, 0, 5.6] : [0]).map((sx, idx) => (
                  <group key={`sign-${idx}`} position={[sx, 1.72, -stationWid / 2 + 0.2]}>
                    <mesh castShadow material={getToonMaterial("#1e3a8a")}>
                      <boxGeometry args={[2.8, 0.72, 0.14]} />
                      <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                    </mesh>
                    {metroSignTex && (
                      <mesh position={[0, 0, 0.08]}>
                        <planeGeometry args={[2.5, 0.6]} />
                        <meshBasicMaterial map={metroSignTex} transparent />
                      </mesh>
                    )}
                    <mesh position={[0, -0.42, 0.04]}>
                      <boxGeometry args={[3.4, 0.07, 0.08]} />
                      <meshStandardMaterial
                        color="#7dd3fc"
                        emissive="#38bdf8"
                        emissiveIntensity={0.85 + nightGlow * 0.65}
                      />
                    </mesh>
                  </group>
                ))}

                {/* Twin Bank of Escalators rising from B2 Platform up to B1 Concourse! */}
                {isDouble && (
                  <group position={[0, 0.37, platformZ + platformW * 0.06]}>
                    {[-1.55, 1.55].map((ex, idx) => {
                      const slopeAngle = idx === 0 ? 0.56 : -0.56;
                      return (
                        <group key={`esc-${idx}`} position={[ex, 1.12, 0]} rotation={[0, 0, slopeAngle]}>
                          {/* Metallic escalator truss */}
                          <mesh castShadow material={getToonMaterial("#64748b")}>
                            <boxGeometry args={[3.9, 0.24, 1.05]} />
                            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                          </mesh>
                          {/* Stepped ribbed escalator treads */}
                          {Array.from({ length: 10 }).map((_, sIdx) => (
                            <mesh
                              key={`step-${sIdx}`}
                              position={[(sIdx - 4.5) * 0.34, 0.14, 0]}
                              material={getToonMaterial("#334155")}
                            >
                              <boxGeometry args={[0.24, 0.06, 0.86]} />
                            </mesh>
                          ))}
                          {/* Sleek glass balustrades + black rubber moving handrails */}
                          {[-0.5, 0.5].map((hz, hIdx) => (
                            <group key={`rail-${hIdx}`} position={[0, 0.42, hz]}>
                              <mesh>
                                <boxGeometry args={[3.85, 0.56, 0.05]} />
                                <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} />
                              </mesh>
                              <mesh position={[0, 0.3, 0]} material={getToonMaterial("#0f172a")}>
                                <boxGeometry args={[3.92, 0.07, 0.09]} />
                              </mesh>
                            </group>
                          ))}
                        </group>
                      );
                    })}
                  </group>
                )}

                {/* Animated Multi-Car Express Subway Train gliding into the B2 platform! */}
                <group ref={metroTrainRef} position={[0, 0.23, trackZ]} visible={false}>
                  {carOffsets.map((cx, idx) => (
                    <group key={`car-${idx}`} position={[cx, 0, 0]}>
                      {/* Streamlined cobalt-blue & silver subway car body */}
                      <mesh position={[0, 0.62, 0]} castShadow material={getToonMaterial("#2563eb")}>
                        <boxGeometry args={[carLen, 1.12, 1.32]} />
                        <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                      </mesh>
                      {/* Crisp silver roof crown + twin AC pods */}
                      <mesh position={[0, 1.22, 0]} material={getToonMaterial("#e2e8f0")}>
                        <boxGeometry args={[carLen - 0.12, 0.12, 1.18]} />
                      </mesh>
                      {[-carLen * 0.24, carLen * 0.24].map((acx, aIdx) => (
                        <mesh key={`ac-${aIdx}`} position={[acx, 1.32, 0]} material={getToonMaterial("#64748b")}>
                          <boxGeometry args={[0.76, 0.09, 0.68]} />
                        </mesh>
                      ))}
                      {/* Golden-yellow express racing stripe along platform side */}
                      <mesh position={[0, 0.34, 0.67]} material={getToonMaterial("#facc15")}>
                        <boxGeometry args={[carLen + 0.02, 0.16, 0.03]} />
                      </mesh>
                      {/* Glowing warm passenger windows along platform side */}
                      {[-carLen * 0.32, 0, carLen * 0.32].map((wx, wIdx) => (
                        <mesh key={`win-${wIdx}`} position={[wx, 0.76, 0.67]}>
                          <boxGeometry args={[carLen * 0.22, 0.42, 0.03]} />
                          <meshStandardMaterial
                            color="#fef9c3"
                            emissive="#fde047"
                            emissiveIntensity={0.85 + nightGlow * 0.6}
                          />
                        </mesh>
                      ))}
                      {/* Dark rubber coupler linking cars */}
                      {idx < carOffsets.length - 1 && (
                        <mesh position={[carLen / 2 + 0.18, 0.58, 0]} material={getToonMaterial("#1e293b")}>
                          <boxGeometry args={[0.36, 0.88, 1.04]} />
                        </mesh>
                      )}
                      {/* Lead car glowing twin headlights (+X) */}
                      {idx === carOffsets.length - 1 && (
                        <>
                          <mesh position={[carLen / 2 + 0.04, 0.4, -0.34]}>
                            <boxGeometry args={[0.08, 0.18, 0.22]} />
                            <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.9} />
                          </mesh>
                          <mesh position={[carLen / 2 + 0.04, 0.4, 0.34]}>
                            <boxGeometry args={[0.08, 0.18, 0.22]} />
                            <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.9} />
                          </mesh>
                        </>
                      )}
                      {/* Tail car glowing twin red taillights (-X) */}
                      {idx === 0 && (
                        <>
                          <mesh position={[-carLen / 2 - 0.04, 0.4, -0.34]}>
                            <boxGeometry args={[0.08, 0.16, 0.2]} />
                            <meshStandardMaterial color="#f87171" emissive="#ef4444" emissiveIntensity={1.5} />
                          </mesh>
                          <mesh position={[-carLen / 2 - 0.04, 0.4, 0.34]}>
                            <boxGeometry args={[0.08, 0.16, 0.2]} />
                            <meshStandardMaterial color="#f87171" emissive="#ef4444" emissiveIntensity={1.5} />
                          </mesh>
                        </>
                      )}
                    </group>
                  ))}
                </group>

                {/* ==================== UPPER FLOOR (B1): GRAND CONCOURSE ==================== */}
                {showUpperConcourse && (
                  <group position={[0, concourseY, 0]}>
                    {/* Architectural bright terrazzo Concourse Mezzanine slabs framing the central open escalator atrium */}
                    {/* West & East full-width Concourse Hall decks */}
                    {[-sideDeckX, sideDeckX].map((dx, idx) => (
                      <mesh
                        key={`cdeck-${idx}`}
                        position={[dx, 0.06, 0]}
                        receiveShadow
                        castShadow
                        material={getToonMaterial("#e2e8f0")}
                      >
                        <boxGeometry args={[sideDeckLen, 0.14, stationWid - 0.28]} />
                        <Edges color={INK_OUTLINE_COLOR} threshold={20} />
                      </mesh>
                    ))}
                    {/* Center Front (+Z) & Back (-Z) Mezzanine Walkways bridging around the central atrium void */}
                    <mesh
                      position={[0, 0.06, stationWid * 0.35]}
                      receiveShadow
                      material={getToonMaterial("#e2e8f0")}
                    >
                      <boxGeometry args={[atriumHalfL * 2 + 0.06, 0.14, stationWid * 0.26]} />
                    </mesh>
                    <mesh
                      position={[0, 0.06, -stationWid * 0.38]}
                      receiveShadow
                      material={getToonMaterial("#cbd5e1")}
                    >
                      <boxGeometry args={[atriumHalfL * 2 + 0.06, 0.14, stationWid * 0.2]} />
                    </mesh>

                    {/* Sleek Glass Atrium Balustrades overlooking the lower B2 Subway Train & Platform */}
                    {[-atriumHalfL, atriumHalfL].map((rx, idx) => (
                      <group key={`atrium-side-${idx}`} position={[rx, 0.46, -0.06]}>
                        <mesh>
                          <boxGeometry args={[0.06, 0.68, stationWid * 0.5]} />
                          <meshStandardMaterial color="#7dd3fc" transparent opacity={0.38} />
                        </mesh>
                        <mesh position={[0, 0.35, 0]} material={getToonMaterial("#1e3a8a")}>
                          <boxGeometry args={[0.1, 0.07, stationWid * 0.52]} />
                        </mesh>
                      </group>
                    ))}
                    {[stationWid * 0.22, -stationWid * 0.28].map((rz, idx) => (
                      <group key={`atrium-long-${idx}`} position={[0, 0.46, rz]}>
                        <mesh>
                          <boxGeometry args={[atriumHalfL * 2, 0.68, 0.06]} />
                          <meshStandardMaterial color="#7dd3fc" transparent opacity={0.38} />
                        </mesh>
                        <mesh position={[0, 0.35, 0]} material={getToonMaterial("#1e3a8a")}>
                          <boxGeometry args={[atriumHalfL * 2 + 0.08, 0.07, 0.1]} />
                        </mesh>
                      </group>
                    ))}

                    {/* Row of Ticket Turnstile Fare Gates on BOTH concourse wings */}
                    {[-sideDeckX * 0.92, sideDeckX * 0.92].map((wingX, wIdx) => (
                      <group key={`gate-bank-${wIdx}`} position={[wingX, 0.13, 0]}>
                        {[-1.7, -0.56, 0.56, 1.7].map((gz, gIdx) => (
                          <group key={`gate-${gIdx}`} position={[0, 0, gz]}>
                            <mesh position={[0, 0.36, 0]} castShadow material={getToonMaterial("#1e3a8a")}>
                              <boxGeometry args={[0.72, 0.72, 0.22]} />
                              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                            </mesh>
                            <mesh position={[0.24, 0.74, 0]}>
                              <boxGeometry args={[0.16, 0.06, 0.14]} />
                              <meshStandardMaterial
                                color="#34d399"
                                emissive="#10b981"
                                emissiveIntensity={0.95 + nightGlow * 0.4}
                              />
                            </mesh>
                            {gIdx < 3 && (
                              <mesh position={[0, 0.4, 0.56]} material={getToonMaterial("#ef4444")}>
                                <boxGeometry args={[0.06, 0.34, 0.72]} />
                              </mesh>
                            )}
                          </group>
                        ))}
                      </group>
                    ))}

                    {/* Illuminated Ticket Vending Machines (TVMs) along the concourse back wall */}
                    {[-sideDeckX - 1.1, -sideDeckX + 1.1, sideDeckX - 1.1, sideDeckX + 1.1].map((mx, idx) => (
                      <group key={`tvm-${idx}`} position={[mx, 0.13, -stationWid / 2 + 0.58]}>
                        <mesh position={[0, 0.68, 0]} castShadow material={getToonMaterial("#1d4ed8")}>
                          <boxGeometry args={[0.92, 1.36, 0.52]} />
                          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                        </mesh>
                        <mesh position={[0, 0.82, 0.28]}>
                          <boxGeometry args={[0.64, 0.52, 0.04]} />
                          <meshStandardMaterial
                            color="#bae6fd"
                            emissive="#38bdf8"
                            emissiveIntensity={0.85 + nightGlow * 0.55}
                          />
                        </mesh>
                        <mesh position={[0, 0.34, 0.28]} material={getToonMaterial("#0f172a")}>
                          <boxGeometry args={[0.42, 0.18, 0.04]} />
                        </mesh>
                      </group>
                    ))}

                    {/* Central Concourse Customer Service & Wayfinding Kiosk */}
                    <group position={[0, 0.13, stationWid * 0.35]}>
                      <mesh position={[0, 0.48, 0]} castShadow material={getToonMaterial("#1e40af")}>
                        <boxGeometry args={[2.8, 0.96, 0.92]} />
                        <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                      </mesh>
                      <mesh position={[0, 0.99, 0]} material={getToonMaterial("#f8fafc")}>
                        <boxGeometry args={[2.92, 0.08, 1.04]} />
                      </mesh>
                      <mesh position={[0, 1.56, 0]} material={getToonMaterial("#1d4ed8")}>
                        <boxGeometry args={[2.6, 0.44, 0.18]} />
                      </mesh>
                      {metroSignTex && (
                        <mesh position={[0, 1.56, 0.1]}>
                          <planeGeometry args={[2.2, 0.38]} />
                          <meshBasicMaterial map={metroSignTex} transparent />
                        </mesh>
                      )}
                    </group>

                    {/* Architectural Glowing Concourse Light Ribbons */}
                    {[-sideDeckX, sideDeckX].map((lx, idx) => (
                      <mesh key={`clight-${idx}`} position={[lx, 2.05, 0]}>
                        <boxGeometry args={[sideDeckLen * 0.72, 0.08, 0.24]} />
                        <meshStandardMaterial
                          color="#e0f2fe"
                          emissive="#7dd3fc"
                          emissiveIntensity={0.75 + nightGlow * 0.55}
                        />
                      </mesh>
                    ))}
                  </group>
                )}
              </group>
            );
          })()}

          {/* SKY CATHEDRAL (4x3, 5★): warm-cream sanctuary, 4 rows of wooden pews, crimson aisle runner, ornate golden altar + candelabra, stained-glass arches & towering golden bell spire + cross! */}
          {room.type === "cathedral" && (
            <group>
              {/* Crimson Center Aisle Runner with Golden Trim */}
              <mesh position={[0, 0.132, 0.45]} material={getToonMaterial("#facc15")}>
                <boxGeometry args={[1.38, 0.016, innerD - 1.55]} />
              </mesh>
              <mesh position={[0, 0.142, 0.45]} material={getToonMaterial("#be123c")}>
                <boxGeometry args={[1.14, 0.018, innerD - 1.6]} />
              </mesh>

              {/* 4 Rows of Wooden Pews flanking left & right of crimson aisle */}
              {[-0.55, 0.28, 1.11, 1.94].map((pz, rIdx) => (
                <group key={`pew-row-${rIdx}`} position={[0, 0.12, pz]}>
                  {[-1, 1].map((side) => (
                    <group key={side} position={[side * (innerW * 0.27), 0, 0]}>
                      {/* Pew seat bench */}
                      <mesh position={[0, 0.28, 0]} castShadow material={getToonMaterial("#92400e")}>
                        <boxGeometry args={[innerW * 0.32, 0.1, 0.42]} />
                      </mesh>
                      {/* Pew backrest */}
                      <mesh position={[0, 0.5, 0.16]} castShadow material={getToonMaterial("#b45309")}>
                        <boxGeometry args={[innerW * 0.32, 0.42, 0.1]} />
                      </mesh>
                      {/* Carved golden pew end-caps */}
                      {[-innerW * 0.155, innerW * 0.155].map((ex, eIdx) => (
                        <mesh
                          key={eIdx}
                          position={[ex, 0.34, 0]}
                          castShadow
                          material={getToonMaterial("#78350f")}
                        >
                          <boxGeometry args={[0.1, 0.62, 0.46]} />
                        </mesh>
                      ))}
                    </group>
                  ))}
                </group>
              ))}

              {/* Ornate Golden Altar & Stepped Marble Dais (back sanctuary) */}
              <group position={[0, 0.12, -innerD * 0.34]}>
                {/* Stepped warm cream dais */}
                <mesh position={[0, 0.11, 0.14]} receiveShadow material={getToonMaterial("#fef9c3")}>
                  <boxGeometry args={[innerW * 0.62, 0.22, 1.82]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.28, -0.04]} receiveShadow material={getToonMaterial("#fffbeb")}>
                  <boxGeometry args={[innerW * 0.48, 0.16, 1.28]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Ornate golden altar table + crimson velvet cloth */}
                <mesh position={[0, 0.68, -0.06]} castShadow material={getToonMaterial("#f59e0b")}>
                  <boxGeometry args={[2.1, 0.64, 0.78]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.72, 0.34]} material={getToonMaterial("#dc2626")}>
                  <boxGeometry args={[0.92, 0.56, 0.04]} />
                </mesh>
                <mesh position={[0, 1.02, -0.06]} material={getToonMaterial("#fffbeb")}>
                  <boxGeometry args={[2.22, 0.07, 0.86]} />
                </mesh>
                {/* Golden altar centerpiece cross */}
                <mesh position={[0, 1.38, -0.14]}>
                  <boxGeometry args={[0.1, 0.64, 0.08]} />
                  <meshStandardMaterial
                    color="#fde047"
                    emissive="#f59e0b"
                    emissiveIntensity={0.55 + nightGlow * 0.65}
                  />
                </mesh>
                <mesh position={[0, 1.48, -0.14]}>
                  <boxGeometry args={[0.38, 0.1, 0.08]} />
                  <meshStandardMaterial
                    color="#fde047"
                    emissive="#f59e0b"
                    emissiveIntensity={0.55 + nightGlow * 0.65}
                  />
                </mesh>
                {/* Twin Glowing Golden Candelabra flanking altar */}
                {[-1.45, 1.45].map((cx, cIdx) => (
                  <group key={`cand-${cIdx}`} position={[cx, 0.36, 0.04]}>
                    <mesh position={[0, 0.46, 0]} castShadow material={getToonMaterial("#f59e0b")}>
                      <cylinderGeometry args={[0.05, 0.16, 0.92, 8]} />
                    </mesh>
                    <mesh position={[0, 0.92, 0]} material={getToonMaterial("#facc15")}>
                      <boxGeometry args={[0.52, 0.07, 0.08]} />
                    </mesh>
                    {[-0.2, 0, 0.2].map((fx, fIdx) => (
                      <group key={`fl-${fIdx}`} position={[fx, 1.04, 0]}>
                        <mesh material={getToonMaterial("#fffbeb")}>
                          <cylinderGeometry args={[0.032, 0.032, 0.18, 6]} />
                        </mesh>
                        <mesh position={[0, 0.14, 0]}>
                          <coneGeometry args={[0.055, 0.14, 6]} />
                          <meshStandardMaterial
                            color="#fef08a"
                            emissive="#f59e0b"
                            emissiveIntensity={1.2 + nightGlow * 0.8}
                          />
                        </mesh>
                      </group>
                    ))}
                  </group>
                ))}
              </group>

              {/* Tall Colorful Stained-Glass Window Arches along Back Wall (glow warmly at night!) */}
              {[
                { x: -innerW * 0.3, top: "#38bdf8", mid: "#c084fc", bot: "#facc15" },
                { x: 0, top: "#facc15", mid: "#fb7185", bot: "#38bdf8" },
                { x: innerW * 0.3, top: "#34d399", mid: "#38bdf8", bot: "#f472b6" },
              ].map((win, idx) => (
                <group
                  key={`sg-back-${idx}`}
                  position={[win.x, backWallH * 0.56, -innerD / 2 + 0.19]}
                >
                  <mesh material={getToonMaterial("#b45309")}>
                    <boxGeometry args={[1.26, backWallH * 0.72, 0.07]} />
                  </mesh>
                  <mesh position={[0, backWallH * 0.18, 0.05]}>
                    <boxGeometry args={[1.04, backWallH * 0.2, 0.04]} />
                    <meshStandardMaterial
                      color={win.top}
                      emissive={win.top}
                      emissiveIntensity={0.55 + nightGlow * 1.15}
                    />
                  </mesh>
                  <mesh position={[0, 0, 0.05]}>
                    <boxGeometry args={[1.04, backWallH * 0.2, 0.04]} />
                    <meshStandardMaterial
                      color={win.mid}
                      emissive={win.mid}
                      emissiveIntensity={0.55 + nightGlow * 1.15}
                    />
                  </mesh>
                  <mesh position={[0, -backWallH * 0.18, 0.05]}>
                    <boxGeometry args={[1.04, backWallH * 0.2, 0.04]} />
                    <meshStandardMaterial
                      color={win.bot}
                      emissive={win.bot}
                      emissiveIntensity={0.55 + nightGlow * 1.15}
                    />
                  </mesh>
                </group>
              ))}

              {/* Stained-Glass Lancet Windows along Left & Right Side Walls */}
              {[-1, 1].map((side) =>
                [-1.65, 0.1, 1.85].map((wz, idx) => {
                  const jewelColors = ["#38bdf8", "#fb7185", "#34d399", "#c084fc", "#facc15"];
                  const cA = jewelColors[(idx + (side > 0 ? 2 : 0)) % jewelColors.length];
                  const cB = jewelColors[(idx + 3) % jewelColors.length];
                  return (
                    <group
                      key={`sg-side-${side}-${idx}`}
                      position={[side * (innerW / 2 - 0.18), wallH * 0.56, wz]}
                    >
                      <mesh material={getToonMaterial("#b45309")}>
                        <boxGeometry args={[0.07, wallH * 0.66, 0.92]} />
                      </mesh>
                      <mesh position={[-side * 0.045, wallH * 0.14, 0]}>
                        <boxGeometry args={[0.04, wallH * 0.26, 0.72]} />
                        <meshStandardMaterial
                          color={cA}
                          emissive={cA}
                          emissiveIntensity={0.5 + nightGlow * 1.1}
                        />
                      </mesh>
                      <mesh position={[-side * 0.045, -wallH * 0.14, 0]}>
                        <boxGeometry args={[0.04, wallH * 0.26, 0.72]} />
                        <meshStandardMaterial
                          color={cB}
                          emissive={cB}
                          emissiveIntensity={0.5 + nightGlow * 1.1}
                        />
                      </mesh>
                    </group>
                  );
                }),
              )}

              {/* Majestic Towering Golden Bell Spire + Cross rising above the sanctuary! */}
              <group position={[0, backWallH + 0.08, -innerD * 0.34]}>
                {/* Sandstone belfry pedestal */}
                <mesh position={[0, 0.36, 0]} castShadow material={getToonMaterial("#fde68a")}>
                  <boxGeometry args={[2.1, 0.72, 1.9]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* 4 arched belfry corner columns framing the swinging golden bell */}
                {[
                  [-0.74, -0.66],
                  [0.74, -0.66],
                  [-0.74, 0.66],
                  [0.74, 0.66],
                ].map(([bx, bz], idx) => (
                  <mesh
                    key={`bcol-${idx}`}
                    position={[bx, 1.24, bz]}
                    castShadow
                    material={getToonMaterial("#fef3c7")}
                  >
                    <boxGeometry args={[0.26, 1.06, 0.26]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                ))}
                {/* Swinging Golden Sanctuary Bell inside the belfry */}
                <group ref={cathedralBellRef} position={[0, 1.62, 0]}>
                  <mesh position={[0, -0.32, 0]} castShadow>
                    <cylinderGeometry args={[0.16, 0.38, 0.56, 10]} />
                    <meshStandardMaterial
                      color="#fde047"
                      emissive="#f59e0b"
                      emissiveIntensity={0.4 + nightGlow * 0.5}
                      metalness={0.55}
                      roughness={0.25}
                    />
                  </mesh>
                </group>
                {/* Belfry golden cornice cap */}
                <mesh position={[0, 1.84, 0]} castShadow material={getToonMaterial("#f59e0b")}>
                  <boxGeometry args={[2.24, 0.18, 2.04]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Tall tapered golden spire roof */}
                <mesh position={[0, 2.98, 0]} castShadow material={getToonMaterial("#eab308")}>
                  <coneGeometry args={[1.18, 2.12, 4]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Radiant Golden Cross crowning the peak */}
                <mesh position={[0, 4.38, 0]}>
                  <boxGeometry args={[0.14, 0.96, 0.14]} />
                  <meshStandardMaterial
                    color="#fef08a"
                    emissive="#f59e0b"
                    emissiveIntensity={0.95 + nightGlow * 0.85}
                  />
                </mesh>
                <mesh position={[0, 4.54, 0]}>
                  <boxGeometry args={[0.62, 0.14, 0.14]} />
                  <meshStandardMaterial
                    color="#fef08a"
                    emissive="#f59e0b"
                    emissiveIntensity={0.95 + nightGlow * 0.85}
                  />
                </mesh>
              </group>
            </group>
          )}
        </group>
        </group>
        );
      })()}

      {/* Automatic Nighttime Interior Lighting — warm indoor lights switch ON at dusk/night! */}
      {nightGlow > 0.12 && room.connected && !isHelipad && !room.vacant && !lightsOff && (
        <group>
          {/* Soft warm indoor floor glow wash so interiors look bright & cozy at night */}
          <mesh position={[0, 0.145, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w - 0.2, d - 0.2]} />
            <meshBasicMaterial
              color={
                room.type === "commercial" || room.type === "carpark"
                  ? "#e0f2fe"
                  : "#fef3c7"
              }
              transparent
              opacity={nightGlow * (isFlat ? 0.2 : 0.28)}
              depthWrite={false}
            />
          </mesh>
          {/* Glowing interior ceiling light fixture / sconce on enclosed rooms */}
          {!isFlat && room.type !== "stairs" && room.type !== "escalator" && (
            <mesh
              geometry={UNIT_BOX_GEOM}
              position={[0, backWallH - 0.08, 0]}
              scale={[Math.min(w * 0.55, 2.4), 0.06, 0.2]}
              material={getGlowMat("#fffbeb", room.type === "commercial" ? "#bae6fd" : "#fcd38d", 0.6 + nightGlow * 1.4)}
            />
          )}
        </group>
      )}

      {/* Night-owl hotel guests: soft flickering cool-blue TV glow until 02:00 */}
      {lightMode === "tv" && !isFlat && <NightOwlTvGlow w={w} d={d} />}

      {/* Late office overtime / cleaner warm glow until 21:00 */}
      {lightMode === "overtime" && !isFlat && !lightsOff && <OvertimeGlow w={w} d={d} h={backWallH} />}

      {/* Construction pop-in: slim golden temporary scaffold fading out over 2.2 s */}
      {room.builtAtTime !== undefined && msSinceBuilt(room.builtAtTime) < CONSTRUCTION_MS && (
        <ConstructionScaffold
          w={w}
          d={d}
          h={isFlat ? 0.9 : isHelipad ? 0.8 : wallH + 0.15}
          builtAtTime={room.builtAtTime}
        />
      )}

      {/* Vacant shops/offices: frosted FOR LEASE storefront + dim warm work-light (not a black void) */}
      {room.vacant && isLeaseType && room.connected && <VacantStorefront w={w} d={d} h={frontWallH} />}

      {/* Room life stages: day-1 move-in crates & rolled rug / thriving accent plant + neon */}
      {!isFlat && !isHelipad && room.connected && !room.vacant && lifeStage === "movein" && (
        <MoveInCrates w={w} d={d} variant={room.variant} />
      )}
      {!isFlat && !isHelipad && room.connected && !room.vacant && lifeStage === "thriving" && (
        <ThrivingAccent
          w={w}
          d={d}
          h={backWallH}
          type={room.type}
          variant={room.variant}
          glow={nightGlow}
          phase={(room.col * 3 + room.row * 5 + room.floor * 7) * 0.31}
        />
      )}

      {/* Animated metro digital departures screen pulse */}
      {room.type === "metro" && (
        <PulsingDigitalScreen
          width={Math.min(w * 0.4, 1.8)}
          height={0.42}
          position={[0, Math.max(1.0, wallH * 0.62), -d / 2 + 0.24]}
        />
      )}

      {/* Lights-off interior shadow: empty rooms read unmistakably DARK beside lively, occupied ones */}
      {lightsOff && !isFlat && !(room.vacant && isLeaseType) && (
        <mesh
          geometry={UNIT_PLANE_GEOM}
          material={room.vacant ? VACANT_DIM_MAT : UNUSED_DARK_MAT}
          position={[0, wallH + 0.06, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[w - 0.12, d - 0.12, 1]}
          raycast={() => null}
        />
      )}

      {/* Heatmap / Zone Overlay Wash */}
      {overlayColor && !overlayStrong && (
        <mesh position={[0, isFlat ? 0.16 : wallH * 0.52, 0]}>
          <boxGeometry args={[w - 0.08, isFlat ? 0.08 : wallH * 0.96, d - 0.08]} />
          <meshBasicMaterial color={overlayColor} transparent opacity={0.34} depthWrite={false} />
        </mesh>
      )}

      {/* Classic SimTower Evaluation View: vivid Blue / Yellow / Red glow with crisp colored rim */}
      {overlayColor && overlayStrong && (
        <group>
          <mesh
            geometry={UNIT_BOX_GEOM}
            position={[0, (isHelipad ? 0.5 : isFlat ? 0.32 : wallH) * 0.52, 0]}
            scale={[w - 0.06, (isHelipad ? 0.5 : isFlat ? 0.32 : wallH) * 0.98, d - 0.06]}
          >
            <meshBasicMaterial
              color={overlayColor}
              transparent
              opacity={overlayColor === EVAL_VACANT ? 0.42 : 0.5}
              depthWrite={false}
            />
            <Edges color={overlayColor} threshold={15} scale={1.01} />
          </mesh>
          <mesh
            geometry={UNIT_PLANE_GEOM}
            position={[0, 0.18, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[w - 0.1, d - 0.1, 1]}
          >
            <meshBasicMaterial color={overlayColor} transparent opacity={0.6} depthWrite={false} />
          </mesh>
          {overlayRadiant && (
            <mesh
              geometry={UNIT_BOX_GEOM}
              position={[0, 0.2, 0]}
              scale={[w + 0.02, 0.06, d + 0.02]}
              material={getGlowMat("#fde047", "#facc15", 1.4)}
            />
          )}
          {overlayLabelTex && (
            <sprite
              position={[0, (isFlat ? 0.6 : isHelipad ? 1.2 : wallH) + 0.55, 0]}
              scale={[1.3, 0.58, 1]}
              renderOrder={6}
            >
              <spriteMaterial map={overlayLabelTex} transparent depthTest={false} />
            </sprite>
          )}
        </group>
      )}

      {/* RCT-style breakdown alert: pulsing hazard ring + wrench/gear + mechanical smoke */}
      {room.brokenDown && (
        <BreakdownAlert3D y={wallH + 0.45} phase={(room.col * 3 + room.row * 11 + room.floor * 7) * 0.37} />
      )}

      {/* RCT Scenery Beauty: drifting leaf / sparkle motes over connected Sky Gardens */}
      {room.type === "garden" && room.connected && (
        <GardenSceneryAura3D phase={(room.col * 5 + room.row * 3 + room.floor * 13) * 0.29} />
      )}

      {/* Floating prestige crest above upgraded (Lv.2 / Lv.3) rooms */}
      {!isFlat && room.connected && room.upgradeLevel !== undefined && room.upgradeLevel >= 2 && (
        <group position={[0, 0, d / 2 - 0.12]}>
          <RoomUpgradeBadge3D
            level={room.upgradeLevel as 2 | 3}
            wallH={isHelipad ? 0.45 : wallH}
            phase={(room.col * 3 + room.row * 11 + room.floor * 7) * 0.37}
          />
        </group>
      )}

      {/* Lively Living Room Props (active & open rooms across all venues!) */}
      {!lightsOff && !room.vacant && room.connected && (
        <>
          {LIVING_PROPS_A_TYPES.has(room.type) && (
            <RoomLivingPropsA
              type={room.type}
              variant={room.variant}
              innerW={innerW}
              innerD={innerD}
              wallH={backWallH}
              doorRotY={doorRotY}
              phase={(room.col * 5 + room.row * 7 + room.floor * 13) * 0.41}
              nightGlow={nightGlow}
              season={season}
            />
          )}
          {LIVING_PROPS_B_TYPES.has(room.type) && (
            <RoomLivingPropsB
              type={room.type}
              variant={room.variant}
              innerW={innerW}
              innerD={innerD}
              wallH={backWallH}
              doorRotY={doorRotY}
              phase={(room.col * 5 + room.row * 7 + room.floor * 13) * 0.41}
              nightGlow={nightGlow}
              season={season}
            />
          )}
        </>
      )}

      {/* FOR LEASE vacancy shutters + badge / rent-tier $$ & $ accents */}
      {(room.vacant || (room.rentTier && room.rentTier !== "normal")) && (
        <RoomStatusAccents
          w={w}
          d={d}
          wallH={wallH}
          isFlat={isFlat}
          isHelipad={isHelipad}
          vacant={Boolean(room.vacant)}
          storefront={isLeaseType}
          rentTier={room.rentTier}
          stackOffset={
            (room.onFire ? 1.05 : 0) +
            (!room.connected ? 0.85 : 0) +
            ((room.type === "hotel" || room.type === "hotel_single") &&
            (room.cleanliness === "dirty" || room.cleanliness === "infested")
              ? 0.8
              : 0)
          }
          phase={(room.col * 7 + room.row * 3 + room.floor * 11) * 0.37}
        />
      )}

      {/* Disconnected Room Warning ("Needs Corridor!") */}
      {!room.connected && disconnectTex && (
        <sprite
          ref={warnRef}
          position={[0, isHelipad ? 1.9 : wallH + 0.85, 0]}
          scale={[1.15, 0.68, 1]}
        >
          <spriteMaterial map={disconnectTex} transparent depthTest={false} />
        </sprite>
      )}

      {/* 3D Fire Emergency Visual: animated flickering cartoon flames + rising smoke puffs + crimson "FIRE!" bubble */}
      {room.onFire && (
        <group>
          {/* Fiery red-orange emergency glow wash on floor */}
          <mesh position={[0, 0.165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w - 0.16, d - 0.16]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.35} depthWrite={false} />
          </mesh>
          {/* 4 animated flickering orange/gold/red cartoon flame tongues */}
          {FIRE_SPOTS.map(([fx, fz], idx) => (
            <group key={`fire-${idx}`} position={[fx * w, 0.45, fz * d]}>
              <mesh
                ref={(el) => {
                  fireOuterRefs.current[idx] = el;
                }}
                geometry={FLAME_OUTER_GEOM}
                position={[0, 0.24, 0]}
              >
                <meshStandardMaterial
                  color={idx % 2 === 0 ? "#ef4444" : "#f97316"}
                  emissive={idx % 2 === 0 ? "#dc2626" : "#ea580c"}
                  emissiveIntensity={1.45}
                />
              </mesh>
              <mesh
                ref={(el) => {
                  fireInnerRefs.current[idx] = el;
                }}
                geometry={FLAME_INNER_GEOM}
                position={[0, 0.12, 0]}
              >
                <meshStandardMaterial
                  color="#fef08a"
                  emissive="#facc15"
                  emissiveIntensity={1.75}
                />
              </mesh>
            </group>
          ))}
          {/* 3 rising dark-gray cartoon smoke puffs */}
          {[0, 1, 2].map((idx) => (
            <mesh
              key={`smoke-${idx}`}
              ref={(el) => {
                smokePuffRefs.current[idx] = el;
              }}
              geometry={SMOKE_PUFF_GEOM}
              position={[0, 1.2 + idx * 0.5, 0]}
            >
              <meshStandardMaterial
                color={idx % 2 === 0 ? "#334155" : "#475569"}
                transparent
                opacity={0.76}
                depthWrite={false}
              />
            </mesh>
          ))}
          {/* Unmissable floating crimson "FIRE!" speech bubble sprite */}
          {fireBubbleTex && (
            <sprite
              ref={fireBubbleRef}
              position={[0, isHelipad ? 2.25 : wallH + 1.25, 0]}
              scale={[1.58, 0.92, 1]}
            >
              <spriteMaterial map={fireBubbleTex} transparent depthTest={false} />
            </sprite>
          )}
        </group>
      )}

      {/* Hotel Cleanliness Bubble Sprite ("DIRTY" amber / "PESTS!" pulsing crimson) */}
      {(room.type === "hotel" || room.type === "hotel_single") &&
        (dirtyBubbleTex || pestBubbleTex) && (
        <sprite
          ref={cleanBubbleRef}
          position={[0, wallH + (room.onFire ? 2.05 : 1.05), 0]}
          scale={[1.36, 0.78, 1]}
        >
          <spriteMaterial
            map={(pestBubbleTex ?? dirtyBubbleTex) as THREE.CanvasTexture}
            transparent
            depthTest={false}
          />
        </sprite>
      )}

      {/* Selected Room Highlight */}
      {isSelected && (
        <mesh position={[0, (isFlat ? 0.45 : isHelipad ? 1.55 : wallH) / 2 + 0.12, 0]}>
          <boxGeometry
            args={[w + 0.16, (isFlat ? 0.5 : isHelipad ? 1.65 : wallH) + 0.18, d + 0.16]}
          />
          <meshBasicMaterial
            ref={selectMatRef}
            color="#f59e0b"
            wireframe
            transparent
            opacity={0.8}
          />
        </mesh>
      )}
    </group>
  );
}, (prev, next) => {
  const a = prev.room;
  const b = next.room;
  const aLit = a.occupants > 0;
  const bLit = b.occupants > 0;
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.floor === b.floor &&
    a.col === b.col &&
    a.row === b.row &&
    a.width === b.width &&
    a.depth === b.depth &&
    a.facing === b.facing &&
    a.doorSide === b.doorSide &&
    a.variant === b.variant &&
    a.connected === b.connected &&
    Boolean(a.vacant) === Boolean(b.vacant) &&
    Boolean(a.onFire) === Boolean(b.onFire) &&
    Boolean(a.brokenDown) === Boolean(b.brokenDown) &&
    a.cleanliness === b.cleanliness &&
    a.rentTier === b.rentTier &&
    a.upgradeLevel === b.upgradeLevel &&
    a.exhibitId === b.exhibitId &&
    a.builtAtTime === b.builtAtTime &&
    aLit === bLit &&
    Boolean(prev.forceLit) === Boolean(next.forceLit) &&
    prev.lightMode === next.lightMode &&
    prev.windowDressing === next.windowDressing &&
    prev.lifeStage === next.lifeStage &&
    Boolean(prev.worn) === Boolean(next.worn) &&
    prev.season === next.season &&
    prev.isSelected === next.isSelected &&
    prev.isActiveSlice === next.isActiveSlice &&
    prev.cutawayEnabled === next.cutawayEnabled &&
    prev.overlayColor === next.overlayColor &&
    prev.overlayStrong === next.overlayStrong &&
    prev.overlayLabel === next.overlayLabel &&
    prev.overlayRadiant === next.overlayRadiant &&
    prev.rampFlip === next.rampFlip &&
    Boolean(prev.isSleeping) === Boolean(next.isSleeping) &&
    prev.nightGlow === next.nightGlow &&
    prev.doorOffset === next.doorOffset &&
    prev.neighborMask === next.neighborMask &&
    prev.wallMask === next.wallMask &&
    prev.exteriorMask === next.exteriorMask
  );
});

/**
 * Left-edge crisp 3D floor number markers (B2..top) for instant spatial orientation.
 */
function FloorNumberMarkers({
  builtFloors,
  activeFloor,
  cutawayEnabled,
  plotBounds,
}: {
  builtFloors: number[];
  activeFloor: number;
  cutawayEnabled: boolean;
  plotBounds: PlotBounds;
}) {
  const frame = getPlotFrame(plotBounds);
  const floors = useMemo(() => {
    const set = new Set<number>(builtFloors);
    set.add(activeFloor);
    return Array.from(set)
      .filter((f) => (!cutawayEnabled ? true : f <= activeFloor))
      .sort((a, b) => a - b);
  }, [builtFloors, activeFloor, cutawayEnabled]);

  const railMin = floors.length ? floorToWorldY(floors[0]) : 0;
  const railMax = floors.length ? floorToWorldY(floors[floors.length - 1]) + FLOOR_HEIGHT : FLOOR_HEIGHT;
  return (
    <group position={[frame.minX - 1.15, 0, frame.maxZ - 0.8]}>
      {/* Slim titanium index rail with champagne floor ticks (architectural monolith plaque spine) */}
      <mesh position={[0, (railMin + railMax) / 2, -0.18]} material={TITANIUM_MAT} raycast={() => null}>
        <boxGeometry args={[0.08, Math.max(0.2, railMax - railMin), 0.08]} />
      </mesh>
      {floors.map((f) => (
        <mesh
          key={`tick-${f}`}
          geometry={UNIT_BOX_GEOM}
          position={[0, floorToWorldY(f) + 0.02, -0.18]}
          scale={[f === activeFloor ? 0.7 : 0.42, 0.04, 0.12]}
          material={f === activeFloor ? getGlowMat("#fde68a", "#f59e0b", 1.2) : CHAMPAGNE_MAT}
          raycast={() => null}
        />
      ))}
      {floors.map((f) => {
        const isCurrent = f === activeFloor;
        const tex = getBadgeTexture(
          formatFloorLabel(f),
          isCurrent ? "#f59e0b" : f < 0 ? "#1e3a5f" : "#334155",
          "#ffffff",
          isCurrent ? "#fef08a" : "#e2e8f0",
        );
        if (!tex) return null;
        return (
          <sprite
            key={f}
            position={[0, floorToWorldY(f) + FLOOR_HEIGHT * 0.45, 0]}
            scale={isCurrent ? [1.45, 0.68, 1] : [1.15, 0.52, 1]}
          >
            <spriteMaterial map={tex} transparent />
          </sprite>
        );
      })}
    </group>
  );
}

/** World-space rectangle of the current (expandable) building plot. */
export function getPlotFrame(b: PlotBounds) {
  const minX = colToWorldX(b.minCol) - TILE_SIZE / 2;
  const maxX = colToWorldX(b.maxCol) + TILE_SIZE / 2;
  const minZ = rowToWorldZ(b.minRow) - TILE_SIZE / 2;
  const maxZ = rowToWorldZ(b.maxRow) + TILE_SIZE / 2;
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

/**
 * Real OPEN two-lane B1 West garage doorway spanning rows B1_CAR_IN_ROW (green IN) and
 * B1_CAR_OUT_ROW (red OUT): outer concrete jambs, a centre divider pillar, a yellow/black hazard
 * header beam, and per-lane overhead signs + painted lane arrows (no blocking wall across either lane!).
 * Local frame: -X = outside (west), +X = inside the plot; -Z = IN lane, +Z = OUT lane.
 */
function B1CarGatePortal({
  x,
  z,
  laneWidth,
  height,
}: {
  x: number;
  z: number;
  laneWidth: number;
  height: number;
}) {
  const inTex = useMemo(() => getBadgeTexture("IN", "#16a34a", "#ffffff", "#bbf7d0"), []);
  const outTex = useMemo(() => getBadgeTexture("OUT", "#dc2626", "#ffffff", "#fecaca"), []);
  const width = laneWidth * 2;
  const stripes = 10;
  const headerH = 0.24;
  const inZ = -laneWidth / 2;
  const outZ = laneWidth / 2;
  // Floor arrow: shaft + 2 chevron barbs pointing toward +dir (dir = +1 inward / -1 outward)
  const arrow = (lz: number, dir: 1 | -1, c: string) => (
    <group position={[0, 0.14, lz]}>
      <P p={[-dir * 0.12, 0, 0]} s={[0.56, 0.012, 0.09]} c={c} />
      {[-1, 1].map((sd) => (
        <P
          key={sd}
          p={[dir * 0.1, 0, sd * 0.08]}
          s={[0.26, 0.012, 0.08]}
          r={[0, dir * sd * (Math.PI / 4), 0]}
          c={c}
        />
      ))}
    </group>
  );
  return (
    <group position={[x, 0, z]}>
      {/* Outer jambs */}
      {[-1, 1].map((side) => (
        <P key={side} p={[0, height / 2, side * (width / 2 + 0.08)]} s={[0.34, height, 0.16]} c="#334155" />
      ))}
      {/* Centre divider pillar + hazard-striped bollard base between the IN and OUT lanes */}
      <P p={[0, height / 2, 0]} s={[0.3, height, 0.14]} c="#475569" />
      {[0, 1, 2].map((i) => (
        <P key={`bol-${i}`} p={[0, 0.2 + i * 0.16, 0]} s={[0.34, 0.08, 0.18]} c={i % 2 ? "#111827" : "#facc15"} />
      ))}
      {/* Hazard header beam across both lanes */}
      {Array.from({ length: stripes }, (_, i) => (
        <P
          key={i}
          p={[0, height - headerH / 2, -width / 2 + (width / stripes) * (i + 0.5)]}
          s={[0.3, headerH, width / stripes]}
          c={i % 2 ? "#111827" : "#facc15"}
        />
      ))}
      {/* Painted lane surfaces + yellow centre divider line */}
      <P p={[0.02, 0.132, inZ]} s={[0.5, 0.01, laneWidth - 0.14]} c="#14532d" />
      <P p={[0.02, 0.132, outZ]} s={[0.5, 0.01, laneWidth - 0.14]} c="#7f1d1d" />
      <P p={[0.02, 0.136, 0]} s={[0.9, 0.012, 0.06]} c="#facc15" />
      {arrow(inZ, 1, "#4ade80")}
      {arrow(outZ, -1, "#f87171")}
      {/* Overhead lane signs */}
      {inTex && (
        <sprite position={[-0.35, height + 0.36, inZ]} scale={[0.8, 0.36, 1]}>
          <spriteMaterial map={inTex} transparent depthTest={false} />
        </sprite>
      )}
      {outTex && (
        <sprite position={[-0.35, height + 0.36, outZ]} scale={[0.9, 0.36, 1]}>
          <spriteMaterial map={outTex} transparent depthTest={false} />
        </sprite>
      )}
      {/* Glowing lane status lamps under the header */}
      <P p={[-0.2, height - headerH - 0.04, inZ]} s={[0.06, 0.06, laneWidth * 0.5]} c="#4ade80" e="#22c55e" gl={1.4} />
      <P p={[-0.2, height - headerH - 0.04, outZ]} s={[0.06, 0.06, laneWidth * 0.5]} c="#f87171" e="#ef4444" gl={1.4} />
    </group>
  );
}

/**
 * Organic Room-Shaped Exterior Facade, Always-On Boundary Windows, Architectural Corners & Terraced Roofs.
 * Instead of forcing a rigid 10×10 box, the building outlook strictly hugs the actual built rooms & lifts
 * on every floor — so stepped setbacks, L-shapes, twin towers, skybridges & cantilevers look genuinely sculptural,
 * and EVERY room face sitting on the building boundary of its floor automatically gets panoramic windows!
 */
function TowerStructureSlabs({
  rooms,
  litRoomIds,
  lifts,
  maxBuiltFloor,
  activeFloor,
  cutawayEnabled,
  nightGlow,
  plotBounds,
  entranceCol,
  entranceRow,
}: {
  rooms: RoomInstance[];
  litRoomIds: ReadonlySet<string>;
  lifts: LiftShaft[];
  maxBuiltFloor: number;
  activeFloor: number;
  cutawayEnabled: boolean;
  nightGlow: number;
  plotBounds: PlotBounds;
  entranceCol: number;
  entranceRow: number;
}) {
  const beaconMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame(({ clock }) => {
    if (beaconMatRef.current) {
      const pulse = 0.75 + Math.sin(clock.getElapsedTime() * 4.5) * 0.65;
      beaconMatRef.current.emissiveIntensity = Math.max(0.2, pulse);
    }
  });

  // Unoccupied bays and outdoor rails reflect the sky even after sunset.
  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#60a5fa",
        emissive: "#fbbf24",
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.14,
        roughness: 0.08,
        metalness: 0.2,
        depthWrite: false,
      }),
    [],
  );
  const occupiedGlass = useMemo(() => glassMat.clone(), [glassMat]);
  useEffect(() => {
    glassMat.color.set(nightGlow > 0.4 ? "#334b78" : "#60a5fa");
    glassMat.opacity = 0.13 + nightGlow * 0.24;
    occupiedGlass.color.set("#ffe9b0");
    occupiedGlass.emissiveIntensity = nightGlow * 1.1;
    occupiedGlass.opacity = 0.13 + nightGlow * 0.32;
  }, [glassMat, occupiedGlass, nightGlow]);
  useEffect(
    () => () => {
      glassMat.dispose();
      occupiedGlass.dispose();
    },
    [glassMat, occupiedGlass],
  );

  const frame = getPlotFrame(plotBounds);
  const TW = frame.w;
  const TD = frame.d;
  const halfW = TW / 2;
  const halfD = TD / 2;
  const glassOffset = 0.14;
  const isBasementCut = cutawayEnabled && activeFloor < 0;
  const topFloor = cutawayEnabled ? Math.max(0, activeFloor) : Math.max(0, maxBuiltFloor);
  const ringIntensity = 0.5 + nightGlow * 1.6;

  // Build exact per-floor room silhouette & boundary window facade in instanced GPU buffers!
  const {
    spandrels,
    reveals,
    mullions,
    kneeWalls,
    headRails,
    glassPanes,
    paneOwners,
    cornerColumns,
    roofCaps,
    roofTrims,
    roofGlows,
    spirePos,
  } = useMemo(() => {
    const sp: BoxSpec[] = [];
    const rv: BoxSpec[] = [];
    const ml: BoxSpec[] = [];
    const kw: BoxSpec[] = [];
    const hr: BoxSpec[] = [];
    const gl: BoxSpec[] = [];
    const owners: string[] = [];
    const cc: BoxSpec[] = [];
    const rc: BoxSpec[] = [];
    const rt: BoxSpec[] = [];
    const rg: BoxSpec[] = [];
    if (isBasementCut) {
      return {
        spandrels: sp,
        reveals: rv,
        mullions: ml,
        kneeWalls: kw,
        headRails: hr,
        glassPanes: gl,
        paneOwners: owners,
        cornerColumns: cc,
        roofCaps: rc,
        roofTrims: rt,
        roofGlows: rg,
        spirePos: null as [number, number, number] | null,
      };
    }

    const occByFloor = new Map<number, Set<string>>();
    const ownerByTile = new Map<string, string>();
    const openAirByFloor = new Map<number, Set<string>>();
    const roofExemptByFloor = new Map<number, Set<string>>();
    const doorEdges = new Set<string>();
    const addToSet = (map: Map<number, Set<string>>, f: number, k: string) => {
      let s = map.get(f);
      if (!s) {
        s = new Set<string>();
        map.set(f, s);
      }
      s.add(k);
    };

    for (const r of rooms) {
      const h = (r.heightFloors ?? ROOM_DEFS[r.type].heightFloors ?? 1) >= 2 ? 2 : 1;
      for (let df = 0; df < h; df++) {
        const f = r.floor + df;
        if (f < 0) continue;
        for (let dc = 0; dc < r.width; dc++) {
          for (let dr = 0; dr < r.depth; dr++) {
            const k = `${r.col + dc},${r.row + dr}`;
            addToSet(occByFloor, f, k);
            ownerByTile.set(`${f}:${k}`, r.id);
            if (r.type === "garden" || r.type === "helipad") {
              addToSet(openAirByFloor, f, k);
              addToSet(roofExemptByFloor, f, k);
            } else if (r.type === "cathedral" || r.type === "atrium") {
              addToSet(roofExemptByFloor, f, k);
            }
          }
        }
      }
      if ((r.type === "stairs" || r.type === "escalator") && r.floor + 1 >= 0) {
        for (let dc = 0; dc < r.width; dc++) {
          for (let dr = 0; dr < r.depth; dr++) {
            addToSet(occByFloor, r.floor + 1, `${r.col + dc},${r.row + dr}`);
          }
        }
      }
      if (r.type === "door" && r.floor === 0) {
        doorEdges.add(`0:${r.col}:${r.row}:${r.facing}`);
      }
    }
    for (const shaft of lifts) {
      for (let f = Math.max(0, shaft.minFloor); f <= shaft.maxFloor; f++) {
        addToSet(occByFloor, f, `${shaft.col},${shaft.row}`);
      }
    }
    // Keep Ground Floor Main Entrance doorway open on its south boundary!
    doorEdges.add(`0:${entranceCol}:${entranceRow}:s`);

    const DIRS: ReadonlyArray<{ dir: CardinalDir; dc: number; dr: number }> = [
      { dir: "n", dc: 0, dr: -1 },
      { dir: "s", dc: 0, dr: 1 },
      { dir: "e", dc: 1, dr: 0 },
      { dir: "w", dc: -1, dr: 0 },
    ];
    const halfT = TILE_SIZE / 2;
    const edgeOut = halfT + 0.04;
    const kneeH = 0.42;

    for (let f = 0; f <= topFloor; f++) {
      const occ = occByFloor.get(f);
      if (!occ || occ.size === 0) continue;
      const occAbove = occByFloor.get(f + 1);
      const openAir = openAirByFloor.get(f);
      const roofExempt = roofExemptByFloor.get(f);
      const baseY = floorToWorldY(f);
      const isSliceTop = cutawayEnabled && f === topFloor;
      const wallH = isSliceTop ? FLOOR_HEIGHT * 0.72 : FLOOR_HEIGHT;
      const glassH = Math.max(0.24, wallH - kneeH - 0.06);
      const seenCorners = new Set<string>();

      for (const k of occ) {
        const [colStr, rowStr] = k.split(",");
        const col = Number(colStr);
        const row = Number(rowStr);
        const wx = colToWorldX(col);
        const wz = rowToWorldZ(row);
        const tileOpenAir = openAir?.has(k) ?? false;
        const tileRoofExempt = roofExempt?.has(k) ?? false;
        const hasAbove = occAbove?.has(k) ?? false;
        const showRoofHere = !hasAbove && !tileRoofExempt && (!cutawayEnabled || f < topFloor);

        if (showRoofHere) {
          rc.push([wx, baseY + FLOOR_HEIGHT + 0.1, wz, TILE_SIZE + 0.06, 0.2, TILE_SIZE + 0.06]);
        }

        for (const { dir, dc, dr } of DIRS) {
          const neighborKey = `${col + dc},${row + dr}`;
          if (occ.has(neighborKey)) continue; // Interior edge — NOT a building boundary!

          const horiz = dc === 0;
          const ex = wx + dc * edgeOut;
          const ez = wz + dr * edgeOut;
          const span = TILE_SIZE + 0.08;

          // 1. Floor-edge travertine spandrel band + champagne reveal beneath
          sp.push([ex, baseY - 0.02, ez, horiz ? span : 0.14, 0.2, horiz ? 0.14 : span]);
          rv.push([ex, baseY - 0.135, ez, horiz ? span - 0.02 : 0.16, 0.035, horiz ? 0.16 : span - 0.02]);

          // 2. Terraced rooftop parapet coping & warm glow ring along exposed roof edges
          if (showRoofHere) {
            const ry = baseY + FLOOR_HEIGHT + 0.22;
            rt.push([ex, ry, ez, horiz ? span + 0.04 : 0.16, 0.08, horiz ? 0.16 : span + 0.04]);
            rg.push([ex, ry + 0.06, ez, horiz ? span : 0.05, 0.045, horiz ? 0.05 : span]);
          }

          // 3. Skip exterior glazing on Ground Main Entrance / Building Doorways
          if (doorEdges.has(`${f}:${col}:${row}:${dir}`)) continue;

          if (tileOpenAir) {
            // Open-air Sky Garden or Helipad boundary: sleek low glass terrace balustrade + champagne rail
            owners.push("");
            gl.push([ex, baseY + 0.28, ez, horiz ? TILE_SIZE - 0.04 : 0.04, 0.44, horiz ? 0.04 : TILE_SIZE - 0.04]);
            hr.push([ex, baseY + 0.52, ez, horiz ? span : 0.09, 0.05, horiz ? 0.09 : span]);
          } else if (!cutawayEnabled && f === 0) {
            // Full-tower exterior: full-height opaque ground-floor podium (no see-through curtain glass)
            const solidH = Math.max(kneeH, FLOOR_HEIGHT - 0.04);
            kw.push([ex, baseY + solidH / 2, ez, horiz ? span : 0.22, solidH, horiz ? 0.22 : span]);
            // Mid-band limestone belt so the solid podium still reads as articulated masonry
            sp.push([
              ex,
              baseY + solidH * 0.52,
              ez,
              horiz ? span + 0.02 : 0.26,
              0.28,
              horiz ? 0.26 : span + 0.02,
            ]);
            hr.push([ex, baseY + solidH - 0.03, ez, horiz ? span : 0.14, 0.08, horiz ? 0.14 : span]);
            rv.push([
              ex,
              baseY + solidH * 0.28,
              ez,
              horiz ? span - 0.08 : 0.05,
              0.05,
              horiz ? 0.05 : span - 0.08,
            ]);
            ml.push([ex, baseY + solidH * 0.55, ez, 0.07, solidH * 0.7, 0.07]);
          } else {
            // TRUE BUILDING BOUNDARY FOR FLOOR f -> ALWAYS HAS PANORAMIC WINDOWS!
            owners.push(ownerByTile.get(`${f}:${k}`) ?? "");
            kw.push([ex, baseY + kneeH / 2, ez, horiz ? span : 0.12, kneeH, horiz ? 0.12 : span]);
            gl.push([
              ex,
              baseY + kneeH + glassH / 2,
              ez,
              horiz ? TILE_SIZE - 0.02 : 0.045,
              glassH,
              horiz ? 0.045 : TILE_SIZE - 0.02,
            ]);
            hr.push([ex, baseY + wallH - 0.03, ez, horiz ? span : 0.11, 0.06, horiz ? 0.11 : span]);
            // Center slim champagne vertical window mullion
            ml.push([ex, baseY + kneeH + glassH / 2, ez, 0.055, glassH, 0.055]);
          }
        }

        // Architectural slim corner columns at every true outer or inner silhouette corner!
        for (const vx of [0, 1]) {
          for (const vz of [0, 1]) {
            const vCol = col + vx;
            const vRow = row + vz;
            const vk = `${vCol},${vRow}`;
            if (seenCorners.has(vk)) continue;
            seenCorners.add(vk);
            let adjCount = 0;
            if (occ.has(`${vCol - 1},${vRow - 1}`)) adjCount++;
            if (occ.has(`${vCol},${vRow - 1}`)) adjCount++;
            if (occ.has(`${vCol - 1},${vRow}`)) adjCount++;
            if (occ.has(`${vCol},${vRow}`)) adjCount++;
            if (adjCount === 1 || adjCount === 3) {
              const cx = colToWorldX(vCol) - halfT;
              const cz = rowToWorldZ(vRow) - halfT;
              cc.push([cx, baseY + wallH / 2, cz, 0.17, wallH + 0.04, 0.17]);
            }
          }
        }
      }
    }

    // Place subtle rooftop spire over an actual top-floor occupied tile (never floating over empty air!)
    let spire: [number, number, number] | null = null;
    if (!cutawayEnabled && topFloor >= 3) {
      const topOcc = occByFloor.get(topFloor);
      const topExempt = roofExemptByFloor.get(topFloor);
      if (topOcc && topOcc.size > 0) {
        const candidates: Array<[number, number]> = [];
        for (const k of topOcc) {
          if (topExempt?.has(k)) continue;
          const [c, r] = k.split(",").map(Number);
          candidates.push([c, r]);
        }
        if (candidates.length > 0) {
          let sumC = 0;
          let sumR = 0;
          for (const [c, r] of candidates) {
            sumC += c;
            sumR += r;
          }
          const avgC = sumC / candidates.length;
          const avgR = sumR / candidates.length;
          let best = candidates[0];
          let bestD = Infinity;
          for (const cand of candidates) {
            const d = Math.hypot(cand[0] - avgC, cand[1] - avgR);
            if (d < bestD) {
              bestD = d;
              best = cand;
            }
          }
          spire = [colToWorldX(best[0]), floorToWorldY(topFloor + 1) + 0.2, rowToWorldZ(best[1])];
        }
      }
    }

    return {
      spandrels: sp,
      reveals: rv,
      mullions: ml,
      kneeWalls: kw,
      headRails: hr,
      glassPanes: gl,
      paneOwners: owners,
      cornerColumns: cc,
      roofCaps: rc,
      roofTrims: rt,
      roofGlows: rg,
      spirePos: spire,
    };
  }, [rooms, lifts, isBasementCut, cutawayEnabled, topFloor, entranceCol, entranceRow]);

  // Only rebatch if the lights on a visible facade actually changed. Interior
  // activity must not cause the structural window geometry to be rebuilt.
  const lightMask = litRoomIds.size
    ? paneOwners.map((id) => litRoomIds.has(id) ? "1" : "0").join("")
    : "";
  const panes = useMemo(() => {
    const warm: BoxSpec[] = [];
    const cool: BoxSpec[] = [];
    glassPanes.forEach((box, i) => (lightMask[i] === "1" ? warm : cool).push(box));
    return { warm, cool };
  }, [glassPanes, lightMask]);

  const travertine = getTexturedSurfaceMaterial(CARTOON_PALETTE.travertine, "travertine");
  const basementConcrete = getTexturedSurfaceMaterial("#6b7380", "concrete");
  const roofGlowMat = useMemo(
    () => getGlowMat("#fff4d6", "#fbbf24", ringIntensity),
    [ringIntensity],
  );

  // Basement cutaway retaining walls when displaying B1 / B2
  if (isBasementCut) {
    const baseY = floorToWorldY(activeFloor);
    const wallH = FLOOR_HEIGHT * 0.7;
    const showGate = activeFloor === -1;
    const gateZ = (rowToWorldZ(B1_CAR_IN_ROW) + rowToWorldZ(B1_CAR_OUT_ROW)) / 2 - frame.cz;
    const gateHalf = TILE_SIZE;
    const wallMinZ = -TD / 2 - 0.18;
    const wallMaxZ = TD / 2 + 0.18;
    const westSegments = showGate
      ? [
          [wallMinZ, gateZ - gateHalf],
          [gateZ + gateHalf, wallMaxZ],
        ].filter(([z0, z1]) => z1 - z0 > 0.05)
      : [[wallMinZ, wallMaxZ]];
    return (
      <group position={[frame.cx, baseY, frame.cz]}>
        <mesh position={[0, wallH / 2, -halfD - glassOffset]} receiveShadow material={basementConcrete}>
          <boxGeometry args={[TW + 0.36, wallH, 0.2]} />
        </mesh>
        {westSegments.map(([z0, z1]) => (
          <mesh
            key={`west-${z0.toFixed(2)}`}
            position={[-halfW - glassOffset, wallH / 2, (z0 + z1) / 2]}
            receiveShadow
            material={basementConcrete}
          >
            <boxGeometry args={[0.2, wallH, z1 - z0]} />
          </mesh>
        ))}
        {showGate && (
          <B1CarGatePortal x={-halfW - glassOffset} z={gateZ} laneWidth={TILE_SIZE} height={wallH} />
        )}
        <mesh position={[halfW + glassOffset, wallH / 2, 0]} receiveShadow material={basementConcrete}>
          <boxGeometry args={[0.2, wallH, TD + 0.36]} />
        </mesh>
        <mesh position={[0, wallH + 0.02, -halfD - glassOffset]} material={CHAMPAGNE_MAT}>
          <boxGeometry args={[TW + 0.4, 0.04, 0.24]} />
        </mesh>
        <mesh position={[halfW + glassOffset, wallH + 0.02, 0]} material={CHAMPAGNE_MAT}>
          <boxGeometry args={[0.24, 0.04, TD + 0.4]} />
        </mesh>
      </group>
    );
  }

  const entranceWorldX = colToWorldX(entranceCol);
  const entranceWorldZ = rowToWorldZ(entranceRow) + TILE_SIZE / 2 + 0.06;

  return (
    <group>
      {/* Room-shaped exterior spandrels, knee-walls, mullions, columns, panoramic glass & terraced roofs (9 instanced draw calls!) */}
      <InstancedBoxes boxes={spandrels} material={travertine} receiveShadow />
      <InstancedBoxes boxes={reveals} material={CHAMPAGNE_MAT} />
      <InstancedBoxes boxes={kneeWalls} material={travertine} receiveShadow />
      <InstancedBoxes boxes={headRails} material={TITANIUM_MAT} />
      <InstancedBoxes boxes={mullions} material={CHAMPAGNE_MAT} />
      <InstancedBoxes boxes={cornerColumns} material={TITANIUM_MAT} receiveShadow />
      <InstancedBoxes boxes={panes.cool} material={glassMat} />
      <InstancedBoxes boxes={panes.warm} material={occupiedGlass} />
      <InstancedBoxes boxes={roofCaps} material={travertine} receiveShadow />
      <InstancedBoxes boxes={roofTrims} material={CHAMPAGNE_MAT} />
      <InstancedBoxes boxes={roofGlows} material={roofGlowMat} />

      {/* Ground Floor South Main Entrance anchored to the ACTUAL entrance lobby tile */}
      <group position={[entranceWorldX, 0, entranceWorldZ]}>
        {[-1, 1].map((side) => (
          <mesh key={`jamb-${side}`} position={[side * TILE_SIZE * 0.52, FLOOR_HEIGHT * 0.42, 0]} material={CHAMPAGNE_MAT}>
            <boxGeometry args={[0.12, FLOOR_HEIGHT * 0.84, 0.2]} />
          </mesh>
        ))}
        <mesh position={[0, FLOOR_HEIGHT * 0.86, 0]} material={CHAMPAGNE_MAT}>
          <boxGeometry args={[TILE_SIZE * 1.16, 0.12, 0.22]} />
        </mesh>
        {[-TILE_SIZE * 0.26, TILE_SIZE * 0.26].map((dx, i) => (
          <mesh
            key={`mdoor-${i}`}
            position={[dx, FLOOR_HEIGHT * 0.4, 0.02]}
            material={cutawayEnabled ? ENTRANCE_GLASS_MAT : ENTRANCE_OPAQUE_MAT}
          >
            <boxGeometry args={[TILE_SIZE * 0.48, FLOOR_HEIGHT * 0.78, 0.04]} />
          </mesh>
        ))}
        {[-0.08, 0.08].map((dx) => (
          <mesh key={`pull-${dx}`} position={[dx, FLOOR_HEIGHT * 0.38, 0.07]} material={CHAMPAGNE_MAT}>
            <boxGeometry args={[0.03, 0.5, 0.03]} />
          </mesh>
        ))}
        <mesh position={[0, 0.03, 0.26]} material={getTexturedSurfaceMaterial(CARTOON_PALETTE.travertineDeep, "travertine")}>
          <boxGeometry args={[TILE_SIZE * 0.96, 0.04, 0.56]} />
        </mesh>
      </group>

      {/* A striped turquoise awning is visible from either isometric angle. */}
      {(!cutawayEnabled || activeFloor >= 1) && (
        <group position={[entranceWorldX, FLOOR_HEIGHT - 0.1, entranceWorldZ + 0.04]}>
          <mesh castShadow position={[0, 0, 0.72]} material={getToonMaterial("#007f88")}>
            <boxGeometry args={[TILE_SIZE * 2.1, 0.11, 1.36]} />
          </mesh>
          {[-1.5, -0.5, 0.5, 1.5].map((stripe) => (
            <mesh
              key={stripe}
              geometry={UNIT_BOX_GEOM}
              position={[stripe * 0.98, 0.06, 0.72]}
              scale={[0.4, 0.025, 1.36]}
              material={getToonMaterial("#fcf0cb")}
            />
          ))}
          <mesh position={[0, -0.05, 1.4]} material={CHAMPAGNE_MAT}>
            <boxGeometry args={[TILE_SIZE * 2.14, 0.22, 0.06]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={`edge-${side}`} position={[side * TILE_SIZE * 1.05, 0, 0.7]} material={CHAMPAGNE_MAT}>
              <boxGeometry args={[0.06, 0.1, 1.36]} />
            </mesh>
          ))}
          <mesh
            geometry={UNIT_BOX_GEOM}
            position={[0, -0.12, 1.44]}
            scale={[TILE_SIZE * 2.1, 0.065, 0.05]}
            material={getGlowMat("#fff7e0", "#fcd38d", 0.7 + nightGlow * 1.4)}
          />
        </group>
      )}

      {/* Sleek rooftop architectural spire perched cleanly on an actual top-floor roof tile */}
      {spirePos && (
        <group position={spirePos}>
          <mesh position={[0, 0.28, 0]} castShadow material={TITANIUM_MAT}>
            <boxGeometry args={[1.4, 0.56, 1.4]} />
          </mesh>
          <mesh position={[0, 0.56 + 1.5, 0]} castShadow material={CHAMPAGNE_MAT}>
            <cylinderGeometry args={[0.04, 0.18, 3.0, 8]} />
          </mesh>
          <mesh position={[0, 0.56 + 3.1, 0]}>
            <sphereGeometry args={[0.14, 10, 10]} />
            <meshStandardMaterial ref={beaconMatRef} color="#ef4444" emissive="#ef4444" emissiveIntensity={1.2} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Per-floor structural floor slab:
 * - Basements (B1/B2) render the full excavated underground concrete slab with lift/stair/ramp/double-height cutouts.
 * - Above-ground floors (0F+) strictly follow the ACTUAL built rooms & corridors on that floor (NOT a forced 10×10 rectangle!)
 *   so stepped setbacks, twin towers, skybridges & sculptural silhouettes have real open sky around them!
 */
function FloorSlab({
  floor,
  activeFloor,
  lifts,
  rooms,
  plotBounds,
}: {
  floor: number;
  activeFloor: number;
  lifts: LiftShaft[];
  rooms: RoomInstance[];
  plotBounds: PlotBounds;
}) {
  const holes: string[] = [];
  for (const shaft of lifts) {
    if (shaft.minFloor <= floor && shaft.maxFloor >= floor) holes.push(`${shaft.col},${shaft.row},1,1`);
  }
  for (const room of rooms) {
    if (room.floor !== floor - 1) continue;
    if (room.type === "stairs") holes.push(`${room.col},${room.row},1,1`);
    else if (room.type === "escalator" || room.type === "car_ramp" || (room.heightFloors ?? 1) >= 2)
      holes.push(`${room.col},${room.row},${room.width},${room.depth}`);
  }
  const holesKey = holes.sort().join(";");
  const { minCol, maxCol, minRow, maxRow } = plotBounds;

  // Unbuilt ground lots cover the basement while retaining real shaft and ramp openings.
  const { aboveGroundBoxes, lawn } = useMemo(() => {
    const boxes: BoxSpec[] = [];
    const lawn: BoxSpec[] = [];
    if (floor < 0) return { aboveGroundBoxes: boxes, lawn };
    const voidSet = new Set<string>();
    for (const shaft of lifts) {
      if (shaft.minFloor <= floor && shaft.maxFloor >= floor) {
        voidSet.add(`${shaft.col},${shaft.row}`);
      }
    }
    for (const room of rooms) {
      if (room.floor === floor && (room.type === "stairs" || room.type === "atrium")) {
        voidSet.add(`${room.col},${room.row}`);
      } else if (
        room.floor === floor - 1 &&
        (room.type === "stairs" ||
          room.type === "escalator" ||
          room.type === "car_ramp" ||
          (room.heightFloors ?? 1) >= 2)
      ) {
        for (let dc = 0; dc < room.width; dc++) {
          for (let dr = 0; dr < room.depth; dr++) {
            voidSet.add(`${room.col + dc},${room.row + dr}`);
          }
        }
      }
    }
    const builtSet = new Set<string>();
    for (const room of rooms) {
      if (room.floor !== floor) continue;
      for (let dc = 0; dc < room.width; dc++) {
        for (let dr = 0; dr < room.depth; dr++) {
          const k = `${room.col + dc},${room.row + dr}`;
          if (!voidSet.has(k)) builtSet.add(k);
        }
      }
    }
    const y = floorToWorldY(floor) - 0.05;
    for (const k of builtSet) {
      const [c, r] = k.split(",").map(Number);
      boxes.push([colToWorldX(c), y, rowToWorldZ(r), TILE_SIZE + 0.02, 0.1, TILE_SIZE + 0.02]);
    }
    if (floor === 0) {
      for (let c = minCol; c <= maxCol; c++) {
        for (let r = minRow; r <= maxRow; r++) {
          const key = `${c},${r}`;
          if (!builtSet.has(key) && !voidSet.has(key)) {
            lawn.push([colToWorldX(c), y - 0.01, rowToWorldZ(r), TILE_SIZE, 0.1, TILE_SIZE]);
          }
        }
      }
    }
    return { aboveGroundBoxes: boxes, lawn };
  }, [floor, lifts, rooms, minCol, maxCol, minRow, maxRow]);

  // Basement floors (B1/B2): full excavated concrete slab with real lift/ramp/metro cutouts
  const basementGeometry = useMemo(() => {
    if (floor >= 0) return null;
    const frame = getPlotFrame({ minCol, maxCol, minRow, maxRow });
    const x0 = frame.minX - 0.09;
    const x1 = frame.maxX + 0.09;
    const y0 = -frame.maxZ - 0.09;
    const y1 = -frame.minZ + 0.09;
    const shape = new THREE.Shape();
    shape.moveTo(x0, y0);
    shape.lineTo(x1, y0);
    shape.lineTo(x1, y1);
    shape.lineTo(x0, y1);
    shape.closePath();
    for (const cell of holesKey.split(";").filter(Boolean)) {
      const [col, row, cw, cd] = cell.split(",").map(Number);
      const hx0 = colToWorldX(col) - TILE_SIZE / 2 + 0.06;
      const hx1 = colToWorldX(col + cw - 1) + TILE_SIZE / 2 - 0.06;
      const hz0 = rowToWorldZ(row) - TILE_SIZE / 2 + 0.06;
      const hz1 = rowToWorldZ(row + cd - 1) + TILE_SIZE / 2 - 0.06;
      const hole = new THREE.Path();
      hole.moveTo(hx0, -hz1);
      hole.lineTo(hx0, -hz0);
      hole.lineTo(hx1, -hz0);
      hole.lineTo(hx1, -hz1);
      hole.closePath();
      shape.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
  }, [floor, holesKey, minCol, maxCol, minRow, maxRow]);

  useEffect(() => () => basementGeometry?.dispose(), [basementGeometry]);

  if (floor >= 0) {
    return (
      <>
        <InstancedBoxes
          boxes={aboveGroundBoxes}
          receiveShadow
          material={getTexturedSurfaceMaterial(floor === activeFloor ? "#efe9df" : "#d9d2c5", "travertine", 0.4)}
        />
        <InstancedBoxes
          boxes={lawn}
          receiveShadow
          material={getTexturedSurfaceMaterial(CARTOON_PALETTE.grassMid, "grass")}
        />
      </>
    );
  }

  return (
    <mesh
      geometry={basementGeometry!}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, floorToWorldY(floor) - 0.1, 0]}
      receiveShadow
      material={getTexturedSurfaceMaterial("#6b7380", "concrete", 0.4)}
    />
  );
}

/**
 * Architectural open stairwell collar & safety guardrails rendered on the floor ABOVE a stair (stair.floor + 1).
 * The tile stays strictly empty so the rising stair from the floor below is clearly visible;
 * guardrails enclose the 3 non-walkway sides while leaving the side connected to a walkable corridor/lobby open!
 */
function StairUpperOpening({
  stair,
  openDir,
  isSelected,
  isActiveFloor,
  onSelect,
}: {
  stair: RoomInstance;
  openDir: CardinalDir | null;
  isSelected: boolean;
  isActiveFloor: boolean;
  onSelect: (id: string) => void;
}) {
  const warningSpriteRef = useRef<THREE.Sprite | null>(null);
  const warningTexture = useMemo(
    () => getSpeechBubbleTexture("!", "#f59e0b", "#ffffff"),
    [],
  );

  useFrame(({ clock }) => {
    if (warningSpriteRef.current) {
      const t = clock.getElapsedTime();
      warningSpriteRef.current.position.y = 1.12 + Math.sin(t * 4.2) * 0.08;
    }
  });

  const upperFloor = stair.floor + 1;
  const x = colToWorldX(stair.col);
  const y = floorToWorldY(upperFloor);
  const z = rowToWorldZ(stair.row);
  const half = (TILE_SIZE - 0.14) / 2;
  const rimThick = 0.09;
  const railH = 0.56;
  const isConnected = openDir !== null;
  // U-shaped stairs exit on the SAME side as their lower entrance (stair.facing)
  const exitDir = stair.facing;
  const trimColor = isSelected ? "#facc15" : isConnected ? "#6366f1" : "#f59e0b";

  const sides: Array<{
    dir: CardinalDir;
    pos: [number, number, number];
    rimArgs: [number, number, number];
    railArgs: [number, number, number];
    glassArgs: [number, number, number];
  }> = [
    {
      dir: "n",
      pos: [0, 0, -half],
      rimArgs: [TILE_SIZE - 0.06, 0.07, rimThick],
      railArgs: [TILE_SIZE - 0.14, 0.07, 0.07],
      glassArgs: [TILE_SIZE - 0.22, railH - 0.1, 0.03],
    },
    {
      dir: "s",
      pos: [0, 0, half],
      rimArgs: [TILE_SIZE - 0.06, 0.07, rimThick],
      railArgs: [TILE_SIZE - 0.14, 0.07, 0.07],
      glassArgs: [TILE_SIZE - 0.22, railH - 0.1, 0.03],
    },
    {
      dir: "w",
      pos: [-half, 0, 0],
      rimArgs: [rimThick, 0.07, TILE_SIZE - 0.06],
      railArgs: [0.07, 0.07, TILE_SIZE - 0.14],
      glassArgs: [0.03, railH - 0.1, TILE_SIZE - 0.22],
    },
    {
      dir: "e",
      pos: [half, 0, 0],
      rimArgs: [rimThick, 0.07, TILE_SIZE - 0.06],
      railArgs: [0.07, 0.07, TILE_SIZE - 0.14],
      glassArgs: [0.03, railH - 0.1, TILE_SIZE - 0.22],
    },
  ];

  return (
    <group
      position={[x, y, z]}
      onClick={(e) => {
        if (useGameStore.getState().activeTool !== "select") return;
        e.stopPropagation();
        onSelect(stair.id);
      }}
    >
      {/* 4 corner guardrail posts */}
      {[
        [-half, -half],
        [half, -half],
        [-half, half],
        [half, half],
      ].map(([px, pz], idx) => (
        <mesh
          key={`post-${idx}`}
          position={[px, railH / 2 + 0.02, pz]}
          material={getToonMaterial("#334155")}
        >
          <boxGeometry args={[0.09, railH + 0.04, 0.09]} />
        </mesh>
      ))}

      {/* Floor opening rim + safety glass guardrails (same-side exit stays OPEN so commuters step off cleanly!) */}
      {sides.map((side) => {
        const isOpenEntry = side.dir === exitDir;
        return (
          <group key={side.dir} position={side.pos}>
            {/* Crisp floor cutout collar rim */}
            <mesh
              position={[0, 0.035, 0]}
              material={getToonMaterial(isOpenEntry ? (isConnected ? "#818cf8" : "#f59e0b") : trimColor)}
            >
              <boxGeometry args={side.rimArgs} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
            {isOpenEntry ? (
              /* Glowing step-off threshold bar into adjacent walkable corridor/lobby (amber if corridor needed!) */
              <mesh position={[0, 0.075, 0]}>
                <boxGeometry args={side.railArgs} />
                <meshStandardMaterial
                  color={isConnected ? "#34d399" : "#fbbf24"}
                  emissive={isConnected ? "#10b981" : "#f59e0b"}
                  emissiveIntensity={isActiveFloor ? 0.95 : 0.4}
                />
              </mesh>
            ) : (
              /* Safety glass balustrade + indigo top handrail on enclosed sides */
              <>
                <mesh position={[0, railH / 2 + 0.02, 0]}>
                  <boxGeometry args={side.glassArgs} />
                  <meshStandardMaterial
                    color={isConnected ? "#c7d2fe" : "#fde68a"}
                    transparent
                    opacity={0.34}
                    depthWrite={false}
                  />
                </mesh>
                <mesh
                  position={[0, railH + 0.02, 0]}
                  material={getToonMaterial(trimColor)}
                >
                  <boxGeometry args={side.railArgs} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
              </>
            )}
          </group>
        );
      })}

      {/* Floating amber warning indicator when upper stairwell opening has no adjacent walkable corridor/lobby */}
      {!isConnected && warningTexture && (
        <sprite ref={warningSpriteRef} position={[0, 1.12, 0]} scale={[1.08, 0.64, 1]}>
          <spriteMaterial map={warningTexture} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  );
}

export function RoomModels() {
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const selected = useGameStore((s) => s.selected);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const overlayMode = useGameStore((s) => s.overlayMode);
  const floorStats = useGameStore((s) => s.metrics.floorStats);
  const floorLitter = useGameStore((s) => s.metrics.floorLitter);
  const floorFootfall = useGameStore((s) => s.metrics.floorFootfall);
  const season = useGameStore((s) => s.metrics.season);
  const weather = useGameStore((s) => s.metrics.weather);
  const day = useGameStore((s) => s.day);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const plotBounds = useGameStore((s) => s.plotBounds) ?? INITIAL_PLOT_BOUNDS;
  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);

  // Quantize nightGlow slightly so rooms don't re-render every frame unnecessarily
  const nightGlow = Math.round(getSkyPalette(timeMinutes).nightGlow * 10) / 10;
  // Whole-minute resolution is plenty for staggered per-room schedules (props stay referentially stable)
  const dayMinute = Math.floor(((timeMinutes % 1440) + 1440) % 1440);

  const handleSelectRoom = useCallback(
    (id: string) => setSelected({ kind: "room", id }),
    [setSelected],
  );
  const handleDemolishRoom = useCallback(
    (floor: number, col: number, row: number) => {
      demolishAt(floor, col, row);
    },
    [demolishAt],
  );

  // Cheap structural topology signature: only changes when rooms/lifts are added, removed, or re-oriented
  // (avoids recomputing 2D adjacency/wall/door maps 60 times per second on live simulation ticks!)
  const layoutSig = useMemo(() => {
    let sig = `${rooms.length}|${lifts.length}|${plotBounds.minCol},${plotBounds.maxCol},${plotBounds.minRow},${plotBounds.maxRow}|`;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      sig += `${r.id}:${r.type}:${r.floor}:${r.col}:${r.row}:${r.width}x${r.depth}:${r.facing}:${r.doorSide ?? ""};`;
    }
    for (let i = 0; i < lifts.length; i++) {
      const l = lifts[i];
      sig += `L${l.id}:${l.col}:${l.row}:${l.minFloor}-${l.maxFloor}:${l.doorFacing};`;
    }
    return sig;
  }, [rooms, lifts, plotBounds.minCol, plotBounds.maxCol, plotBounds.minRow, plotBounds.maxRow]);

  const layoutSnapshotRef = useRef<{ sig: string; rooms: RoomInstance[]; lifts: LiftShaft[] }>({
    sig: "",
    rooms,
    lifts,
  });
  if (layoutSnapshotRef.current.sig !== layoutSig) {
    layoutSnapshotRef.current = { sig: layoutSig, rooms, lifts };
  }
  const structRooms = layoutSnapshotRef.current.rooms;
  const structLifts = layoutSnapshotRef.current.lifts;

  const doorOffsets = useMemo(
    () =>
      new Map(
        structRooms.map((room) => {
          if (ROOM_DEFS[room.type].walkable) return [room.id, 0] as const;
          const door =
            room.type === "metro"
              ? getMetroConcourseDoor(room, structRooms) ?? getRoomDoor(room, structRooms)
              : getRoomDoor(room, structRooms);
          if (!door) return [room.id, 0] as const;
          const dx = (door.col - room.col - (room.width - 1) / 2) * TILE_SIZE;
          const dz = (door.row - room.row - (room.depth - 1) / 2) * TILE_SIZE;
          // Offset measured along the wall that actually holds the doorway (room.doorSide)
          const angle = dirToRotationY(room.doorSide ?? room.facing);
          return [room.id, dx * Math.cos(angle) - dz * Math.sin(angle)] as const;
        }),
      ),
    [structRooms],
  );

  // Compute 4-bit cardinal neighbor mask (N/E/S/W) for corridor & lobby auto-tiling
  const neighborMasks = useMemo(() => {
    const walkableSet = new Set<string>();
    for (const r of structRooms) {
      if (ROOM_DEFS[r.type].walkable) {
        for (let dc = 0; dc < r.width; dc++) {
          for (let dr = 0; dr < r.depth; dr++) {
            walkableSet.add(`${r.floor}:${r.col + dc}:${r.row + dr}`);
          }
        }
      }
    }
    // Also mark lift door links & stair landing links (both lower stair on f and rising stairwell opening from f-1!)
    const liftDoorLinks = new Set<string>();
    for (const shaft of structLifts) {
      for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) {
        const door = getLiftDoorCell(shaft, f);
        liftDoorLinks.add(`${f}:${door.col}:${door.row}->${shaft.col}:${shaft.row}`);
      }
    }
    for (const r of structRooms) {
      if (r.type !== "stairs") continue;
      const lowerDoor = getRoomDoor(r, structRooms);
      if (lowerDoor) {
        liftDoorLinks.add(
          `${r.floor}:${lowerDoor.col}:${lowerDoor.row}->${r.col}:${r.row}`,
        );
      }
      const upperLanding = getStairUpperLanding(r, structRooms);
      if (upperLanding) {
        liftDoorLinks.add(
          `${r.floor + 1}:${upperLanding.cell.col}:${upperLanding.cell.row}->${r.col}:${r.row}`,
        );
      }
    }

    const masks = new Map<string, number>();
    // Car roads auto-tile against roads, car ramps, the B1 cells a B2 ramp surfaces into, and the
    // B1 West Gate portal just outside the plot so dashed centrelines run seamlessly.
    const roadSet = new Set<string>();
    for (const r of structRooms) {
      if (r.type !== "road" && r.type !== "car_ramp") continue;
      for (let dc = 0; dc < r.width; dc++) {
        for (let dr = 0; dr < r.depth; dr++) {
          roadSet.add(`${r.floor}:${r.col + dc}:${r.row + dr}`);
          if (r.type === "car_ramp") roadSet.add(`${r.floor + 1}:${r.col + dc}:${r.row + dr}`);
        }
      }
    }
    // Two-lane B1 West portal: IN lane (row 5) + OUT lane (row 6)
    roadSet.add(`-1:${plotBounds.minCol - 1}:${B1_CAR_IN_ROW}`);
    roadSet.add(`-1:${plotBounds.minCol - 1}:${B1_CAR_OUT_ROW}`);
    for (const r of structRooms) {
      if (r.type !== "road") continue;
      const k = (dc: number, dr: number) => roadSet.has(`${r.floor}:${r.col + dc}:${r.row + dr}`);
      masks.set(
        r.id,
        (k(0, -1) ? MASK_N : 0) | (k(1, 0) ? MASK_E : 0) | (k(0, 1) ? MASK_S : 0) | (k(-1, 0) ? MASK_W : 0),
      );
    }
    for (const r of structRooms) {
      if (r.type !== "corridor" && r.type !== "lobby") continue;
      const f = r.floor;
      const c = r.col;
      const row = r.row;
      let mask = 0;
      if (
        walkableSet.has(`${f}:${c}:${row - 1}`) ||
        liftDoorLinks.has(`${f}:${c}:${row}->${c}:${row - 1}`)
      ) {
        mask |= MASK_N;
      }
      if (
        walkableSet.has(`${f}:${c + 1}:${row}`) ||
        liftDoorLinks.has(`${f}:${c}:${row}->${c + 1}:${row}`)
      ) {
        mask |= MASK_E;
      }
      if (
        walkableSet.has(`${f}:${c}:${row + 1}`) ||
        liftDoorLinks.has(`${f}:${c}:${row}->${c}:${row + 1}`)
      ) {
        mask |= MASK_S;
      }
      if (
        walkableSet.has(`${f}:${c - 1}:${row}`) ||
        liftDoorLinks.has(`${f}:${c}:${row}->${c - 1}:${row}`)
      ) {
        mask |= MASK_W;
      }
      masks.set(r.id, mask);
    }
    return masks;
  }, [structRooms, structLifts, plotBounds.minCol]);

  // Car ramp climb direction follows the getCarRampEndpoints contract exactly:
  // horizontal (width >= depth): facing "w" climbs West, else East;
  // vertical: facing "n" climbs North, else South. flip=true => climbs toward +X/+Z.
  const rampFlips = useMemo(() => {
    const flips = new Map<string, boolean>();
    for (const r of structRooms) {
      if (r.type !== "car_ramp") continue;
      const alongX = r.width >= r.depth;
      flips.set(r.id, alongX ? r.facing !== "w" : r.facing !== "n");
    }
    return flips;
  }, [structRooms]);

  const mainEntrance = useMemo(() => getMainEntranceLobby(structRooms), [structRooms]);
  const entranceCol = mainEntrance?.col ?? 4;
  const entranceRow = mainEntrance?.row ?? plotBounds.maxRow;

  // Compute 4-bit corridor/lobby surrounding wall mask + per-room building-boundary exteriorMask (N/E/S/W):
  // Any room side on floor >= 0 facing empty open air outside gets panoramic windows!
  const { wallMasks, exteriorMasks } = useMemo(() => {
    const occupiedSet = new Set<string>();
    for (const r of structRooms) {
      for (let dc = 0; dc < r.width; dc++) {
        for (let dr = 0; dr < r.depth; dr++) {
          occupiedSet.add(`${r.floor}:${r.col + dc}:${r.row + dr}`);
        }
      }
      if (r.type === "stairs") {
        // Keep the open stairwell landing on floor + 1 open toward adjacent corridors!
        occupiedSet.add(`${r.floor + 1}:${r.col}:${r.row}`);
      } else if ((r.heightFloors ?? ROOM_DEFS[r.type].heightFloors ?? 1) >= 2) {
        // Keep the upper level of 2-story halls & the B1 Subway Concourse open toward adjacent corridors!
        for (let dc = 0; dc < r.width; dc++) {
          for (let dr = 0; dr < r.depth; dr++) {
            occupiedSet.add(`${r.floor + 1}:${r.col + dc}:${r.row + dr}`);
          }
        }
      }
    }
    for (const shaft of structLifts) {
      for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) {
        occupiedSet.add(`${f}:${shaft.col}:${shaft.row}`);
      }
    }

    const masks = new Map<string, number>();
    const extMasks = new Map<string, number>();
    const atriumSet = new Set<string>();
    for (const r of structRooms) {
      if (r.type === "atrium") atriumSet.add(`${r.floor}:${r.col}:${r.row}`);
    }
    for (const r of structRooms) {
      if (r.type === "atrium") {
        // Mall atrium void renders glass balcony railings ONLY along edges meeting a solid non-atrium tile!
        const f = r.floor;
        const c = r.col;
        const row = r.row;
        let mask = 0;
        if (occupiedSet.has(`${f}:${c}:${row - 1}`) && !atriumSet.has(`${f}:${c}:${row - 1}`)) mask |= MASK_N;
        if (occupiedSet.has(`${f}:${c + 1}:${row}`) && !atriumSet.has(`${f}:${c + 1}:${row}`)) mask |= MASK_E;
        if (occupiedSet.has(`${f}:${c}:${row + 1}`) && !atriumSet.has(`${f}:${c}:${row + 1}`)) mask |= MASK_S;
        if (occupiedSet.has(`${f}:${c - 1}:${row}`) && !atriumSet.has(`${f}:${c - 1}:${row}`)) mask |= MASK_W;
        masks.set(r.id, mask);
        continue;
      }
      if (r.floor >= 0 && !ROOM_DEFS[r.type].walkable) {
        let em = 0;
        for (let dc = 0; dc < r.width; dc++) {
          if (!occupiedSet.has(`${r.floor}:${r.col + dc}:${r.row - 1}`)) em |= MASK_N;
          if (!occupiedSet.has(`${r.floor}:${r.col + dc}:${r.row + r.depth}`)) em |= MASK_S;
        }
        for (let dr = 0; dr < r.depth; dr++) {
          if (!occupiedSet.has(`${r.floor}:${r.col - 1}:${r.row + dr}`)) em |= MASK_W;
          if (!occupiedSet.has(`${r.floor}:${r.col + r.width}:${r.row + dr}`)) em |= MASK_E;
        }
        extMasks.set(r.id, em);
      }
      if (r.type !== "corridor" && r.type !== "lobby") continue;
      const f = r.floor;
      const c = r.col;
      const row = r.row;
      let mask = 0;
      if (!occupiedSet.has(`${f}:${c}:${row - 1}`)) mask |= MASK_N;
      if (!occupiedSet.has(`${f}:${c + 1}:${row}`)) mask |= MASK_E;
      // Leave Ground Floor South entrance open to the street plaza!
      const isGroundSouthEntrance = f === 0 && c === entranceCol && row === entranceRow;
      if (!isGroundSouthEntrance && !occupiedSet.has(`${f}:${c}:${row + 1}`)) mask |= MASK_S;
      // Leave the real B1 West Car Entrance/Exit portal open (no wall across the garage doorway!)
      const isB1CarGate =
        f === -1 && c === plotBounds.minCol && (row === B1_CAR_IN_ROW || row === B1_CAR_OUT_ROW);
      if (!isB1CarGate && !occupiedSet.has(`${f}:${c - 1}:${row}`)) mask |= MASK_W;
      masks.set(r.id, mask);
    }
    return { wallMasks: masks, exteriorMasks: extMasks };
  }, [structRooms, structLifts, plotBounds.minCol, entranceCol, entranceRow]);

  const builtFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of structRooms) set.add(r.floor);
    for (const l of structLifts) {
      for (let f = l.minFloor; f <= l.maxFloor; f++) set.add(f);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [structRooms, structLifts]);

  const visibleRooms = useMemo(() => {
    if (!cutawayEnabled) return rooms;
    // Always show all Stairs / Escalators across floors (just like lift wells!)
    return rooms.filter((r) => r.type === "stairs" || r.floor <= activeFloor);
  }, [rooms, cutawayEnabled, activeFloor]);

  const maxBuiltFloor = useMemo(() => {
    let m = 0;
    for (const r of structRooms) {
      if (r.floor > m) m = r.floor;
    }
    return m;
  }, [structRooms]);

  // Compute upper stairwell openings (on stair.floor + 1) visible in current view.
  // Skip when another stair is stacked directly above on stair.floor + 1 so stacked stairs form one continuous shaft!
  const stairUpperOpenings = useMemo(() => {
    const stairCells = new Set<string>();
    for (const r of structRooms) {
      if (r.type === "stairs") stairCells.add(`${r.floor}:${r.col}:${r.row}`);
    }
    return structRooms
      .filter(
        (r) =>
          r.type === "stairs" &&
          !stairCells.has(`${r.floor + 1}:${r.col}:${r.row}`) &&
          (!cutawayEnabled || r.floor + 1 <= activeFloor),
      )
      .map((stair) => ({
        stair,
        openDir: getStairUpperLanding(stair, structRooms)?.dir ?? null,
      }));
  }, [structRooms, cutawayEnabled, activeFloor]);

  // Subtle base concrete slab for built floors under cutaway so empty 10x10 tiles look grounded
  const visibleBuiltFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of structRooms) {
      if (!cutawayEnabled || r.floor <= activeFloor) set.add(r.floor);
    }
    set.add(activeFloor);
    return Array.from(set).sort((a, b) => a - b);
  }, [structRooms, cutawayEnabled, activeFloor]);

  // Corridor / lobby tile coords per floor — where RCT-style litter specks can land
  const litterSpotsByFloor = useMemo(() => {
    const map = new Map<number, Array<{ col: number; row: number }>>();
    for (const r of structRooms) {
      if (r.type !== "corridor" && r.type !== "lobby") continue;
      let list = map.get(r.floor);
      if (!list) {
        list = [];
        map.set(r.floor, list);
      }
      for (let dc = 0; dc < r.width; dc++) {
        for (let dr = 0; dr < r.depth; dr++) list.push({ col: r.col + dc, row: r.row + dr });
      }
    }
    return map;
  }, [structRooms]);

  // Collect from live occupants, never from the cached structural snapshot.
  const litRoomIds = new Set<string>();
  return (
    <group>
      {/* RCT-style corridor litter (swept away by Cleaners) */}
      {floorLitter &&
        visibleBuiltFloors.map((f) => {
          const level = Math.round(floorLitter[f] ?? 0);
          const spots = litterSpotsByFloor.get(f);
          if (level < 25 || !spots || spots.length === 0) return null;
          return <FloorLitterOverlay3D key={`litter-${f}`} floor={f} litterLevel={level} spots={spots} />;
        })}

      {/* Structural floor plates (punches real 1x1 openings for lift wells AND stairs rising from below!) */}
      {visibleBuiltFloors.map((f) => (
        <FloorSlab
          key={`slab-${f}`}
          floor={f}
          activeFloor={activeFloor}
          lifts={structLifts}
          rooms={structRooms}
          plotBounds={plotBounds}
        />
      ))}

      {/* Upper-floor open stairwell collars & guardrails connecting rising stairs to walkable corridors */}
      {stairUpperOpenings.map(({ stair, openDir }) => (
        <StairUpperOpening
          key={`stair-open-${stair.id}`}
          stair={stair}
          openDir={openDir}
          isSelected={selected?.kind === "room" && selected.id === stair.id}
          isActiveFloor={cutawayEnabled && stair.floor + 1 === activeFloor}
          onSelect={handleSelectRoom}
        />
      ))}

      {visibleRooms.map((room) => {
        const attract = overlayMode === "zones" ? getAttractiveness(room) : null;
        const sched = getRoomLightSchedule(room, dayMinute, nightGlow, weather);
        if (nightGlow > 0 && sched.glow > 0 && !sched.sleeping && room.connected &&
            !room.vacant && room.occupants > 0) {
          litRoomIds.add(room.id);
        }
        const isLease = room.type === "mall" || room.type === "foodcourt" || room.type === "commercial";
        const lifeStage: "movein" | "thriving" | null =
          room.vacant
            ? null
            : room.leasedDay !== undefined && day - room.leasedDay <= 1
              ? "movein"
              : isLease && (room.thrivingDays ?? 0) >= 2
                ? "thriving"
                : null;
        const worn =
          (room.type === "corridor" || room.type === "lobby") &&
          (floorFootfall?.[room.floor] ?? 0) > 65 &&
          (floorLitter?.[room.floor] ?? 0) > 25;
        return (
        <RoomMesh
          key={room.id}
          room={room}
          isSelected={selected?.kind === "room" && selected.id === room.id}
          isActiveSlice={cutawayEnabled && room.floor === activeFloor}
          cutawayEnabled={cutawayEnabled}
          overlayColor={
            overlayMode === "satisfaction"
              ? getEvaluationColor(room)
              : overlayMode === "zones"
                ? (attract?.color ?? null)
                : getOverlayColor(overlayMode as OverlayMode, room, floorStats)
          }
          overlayStrong={overlayMode === "satisfaction" || overlayMode === "zones"}
          overlayLabel={attract?.label ?? null}
          overlayRadiant={attract?.radiant ?? false}
          rampFlip={rampFlips.get(room.id) ?? false}
          isSleeping={sched.sleeping}
          forceLit={sched.forceLit}
          lightMode={sched.mode}
          windowDressing={sched.curtains ? "curtains" : sched.blinds ? "blinds" : null}
          lifeStage={lifeStage}
          worn={worn}
          season={season}
          nightGlow={sched.glow}
          doorOffset={doorOffsets.get(room.id) ?? 0}
          neighborMask={neighborMasks.get(room.id) ?? 0}
          wallMask={wallMasks.get(room.id) ?? 0}
          exteriorMask={exteriorMasks.get(room.id) ?? 0}
          onSelect={handleSelectRoom}
          onDemolish={handleDemolishRoom}
        />
        );
      })}

      <TowerStructureSlabs
        rooms={structRooms}
        litRoomIds={litRoomIds}
        lifts={structLifts}
        maxBuiltFloor={maxBuiltFloor}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
        nightGlow={nightGlow}
        plotBounds={plotBounds}
        entranceCol={entranceCol}
        entranceRow={entranceRow}
      />
      <FloorNumberMarkers
        builtFloors={builtFloors}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
        plotBounds={plotBounds}
      />
    </group>
  );
}
