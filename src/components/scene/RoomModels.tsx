"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_ROWS,
  ROOM_DEFS,
  TILE_SIZE,
  TOWER_DEPTH,
  TOWER_WIDTH,
  colToWorldX,
  floorToWorldY,
  formatFloorLabel,
  rowToWorldZ,
} from "@/game/constants";
import type { CardinalDir, LiftShaft, OverlayMode, RentTier, RoomInstance } from "@/game/types";
import { getLiftDoorCell, getRoomDoor, getStairUpperLanding } from "@/game/pathfinding";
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
  getToonMaterial,
} from "./CartoonMaterials";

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
  nightGlow: number;
  doorOffset: number;
  neighborMask: number;
  wallMask: number;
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
  // Walkable infrastructure (corridors / lobbies) is not "evaluated" in classic SimTower
  if (ROOM_DEFS[room.type].walkable || room.type === "stairs") return null;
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
          {!isFlat && !isHelipad && (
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

const RoomMesh = React.memo(function RoomMesh({
  room,
  isSelected,
  isActiveSlice,
  cutawayEnabled,
  overlayColor,
  overlayStrong = false,
  nightGlow,
  doorOffset,
  neighborMask,
  wallMask,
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
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const selectMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const warnRef = useRef<THREE.Sprite | null>(null);

  // Refs for animated facility parts (security beacon, cinema screen, helicopter rotors, metro train, ECG, fire, pests)
  const securityBeaconRef = useRef<THREE.Group | null>(null);
  const cinemaScreenMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const heliGroupRef = useRef<THREE.Group | null>(null);
  const mainRotorRef = useRef<THREE.Group | null>(null);
  const tailRotorRef = useRef<THREE.Group | null>(null);
  const padLightMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const utilFanRef = useRef<THREE.Group | null>(null);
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

  const isFlat = room.type === "corridor" || room.type === "lobby";
  const isHelipad = room.type === "helipad";

  // Low diorama cutaway walls when viewing active slice so bird's-eye interior is unobstructed
  const wallH = isHelipad
    ? 0.45
    : isActiveSlice
      ? FLOOR_HEIGHT * 0.56
      : cutawayEnabled
        ? FLOOR_HEIGHT * 0.88
        : FLOOR_HEIGHT * 0.78;
  const backWallH = isActiveSlice ? FLOOR_HEIGHT * 0.72 : wallH;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);

    if (selectMatRef.current && isSelected) {
      selectMatRef.current.opacity = 0.55 + Math.sin(t * 6) * 0.25;
    }
    if (warnRef.current && !room.connected) {
      warnRef.current.position.y = (isHelipad ? 1.9 : wallH + 0.85) + Math.sin(t * 4.5) * 0.14;
    }
    if (room.type === "utility" && utilFanRef.current) {
      utilFanRef.current.rotation.y += dt * 4.2;
    }
    if (room.type === "security" && securityBeaconRef.current) {
      securityBeaconRef.current.rotation.y += dt * 5.2;
    }
    if (room.type === "medical" && ecgMatRef.current) {
      // Rhythmic ECG heart-rate monitor pulse
      const beat = Math.pow(Math.max(0, Math.sin(t * 4.6)), 6);
      ecgMatRef.current.emissiveIntensity = 0.65 + nightGlow * 0.45 + beat * 0.9;
    }
    if (room.type === "metro" && metroTrainRef.current) {
      const timer = room.metroTrainTimer ?? 0;
      if (timer > 0) {
        metroTrainRef.current.visible = true;
        // Glide smoothly into platform center when arriving, and accelerate smoothly out during final 1.2s
        const targetX = timer < 1.2 ? 1.55 : 0;
        const speed = timer < 1.2 ? 3.2 : 4.2;
        metroTrainXRef.current += (targetX - metroTrainXRef.current) * Math.min(1, dt * speed);
        metroTrainRef.current.position.x = metroTrainXRef.current;
        const edgeFade = Math.max(0.28, 1 - Math.abs(metroTrainXRef.current) * 0.42);
        metroTrainRef.current.scale.set(edgeFade, 1, 1);
      } else {
        metroTrainRef.current.visible = false;
        metroTrainXRef.current = -1.55;
      }
    }
    if (room.type === "cathedral" && cathedralBellRef.current) {
      // Gentle ceremonial swing of the golden sanctuary bell
      cathedralBellRef.current.rotation.z = Math.sin(t * 2.4) * (room.occupants > 0 ? 0.26 : 0.08);
    }
    if (room.type === "cinema" && cinemaScreenMatRef.current) {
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
  const doorRotY = dirToRotationY(room.facing);
  const isEW = room.facing === "e" || room.facing === "w";
  // When rotated 90 deg, interior local dimensions swap neatly
  const innerW = isEW ? d : w;
  const innerD = isEW ? w : d;
  const doorwayWidth = TILE_SIZE * 0.82;
  const leftPartitionWidth = Math.max(0.12, innerW / 2 + doorOffset - doorwayWidth / 2);
  const rightPartitionWidth = Math.max(0.12, innerW / 2 - doorOffset - doorwayWidth / 2);

  const mallTheme = MALL_VARIANTS[room.variant % MALL_VARIANTS.length];
  const officeTheme = COMMERCIAL_VARIANTS[room.variant % COMMERCIAL_VARIANTS.length];
  const resTheme = RESIDENTIAL_VARIANTS[room.variant % RESIDENTIAL_VARIANTS.length];

  const floorColor =
    room.type === "corridor"
      ? CARTOON_PALETTE.terrazzoBase
      : room.type === "lobby"
        ? "#d97706"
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
                                  : room.type === "utility"
                                    ? "#d1fae5"
                                    : room.type === "metro"
                                      ? "#1e293b"
                                      : room.type === "cathedral"
                                        ? "#fde68a"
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
                        : "#fff7ed";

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
  const hallwayWallH = isActiveSlice
    ? FLOOR_HEIGHT * 0.46
    : cutawayEnabled
      ? FLOOR_HEIGHT * 0.72
      : FLOOR_HEIGHT * 0.68;

  const runnerW = TILE_SIZE * 0.52;
  const runnerTrimW = runnerW + 0.16;
  const armLen = TILE_SIZE * 0.5;
  const armOffset = TILE_SIZE * 0.25;

  return (
    <group
      position={[centerX, baseY, centerZ]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Floor slab (seamless flush edge for corridors/lobbies) */}
      <mesh
        position={[0, 0.06, 0]}
        receiveShadow
        castShadow={!isFlat}
        material={getToonMaterial(floorColor)}
      >
        <boxGeometry args={[isFlat ? w - 0.01 : w - 0.04, 0.12, isFlat ? d - 0.01 : d - 0.04]} />
      </mesh>

      {/* Auto-tiled Corridor: vibrant teal-slate walkway with high-contrast turquoise carpet runner */}
      {room.type === "corridor" && (
        <group>
          {/* Outer deep petrol border trim under hub & connected arms */}
          <mesh position={[0, 0.124, 0]} receiveShadow material={getToonMaterial("#0f4c5c")}>
            <boxGeometry args={[runnerTrimW, 0.016, runnerTrimW]} />
          </mesh>
          {/* Central vibrant turquoise walkway hub */}
          <mesh position={[0, 0.132, 0]} receiveShadow material={getToonMaterial("#2dd4bf")}>
            <boxGeometry args={[runnerW, 0.018, runnerW]} />
          </mesh>

          {hasN && (
            <group>
              <mesh
                position={[0, 0.124, -armOffset]}
                receiveShadow
                material={getToonMaterial("#0f4c5c")}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, -armOffset]}
                receiveShadow
                material={getToonMaterial("#2dd4bf")}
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
                material={getToonMaterial("#0f4c5c")}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, armOffset]}
                receiveShadow
                material={getToonMaterial("#2dd4bf")}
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
                material={getToonMaterial("#0f4c5c")}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[armOffset, 0.132, 0]}
                receiveShadow
                material={getToonMaterial("#2dd4bf")}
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
                material={getToonMaterial("#0f4c5c")}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[-armOffset, 0.132, 0]}
                receiveShadow
                material={getToonMaterial("#2dd4bf")}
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
              material={getToonMaterial("#fef08a")}
            >
              <boxGeometry args={[0.42, 0.012, 0.42]} />
            </mesh>
          ) : (
            <mesh position={[0, 0.142, 0]} material={getToonMaterial("#ccfbf1")}>
              <boxGeometry args={[0.2, 0.01, 0.2]} />
            </mesh>
          )}
        </group>
      )}

      {/* Auto-tiled Lobby / Sky Lobby: rich royal amber-gold marble + plush warm gold carpet runners */}
      {room.type === "lobby" && (
        <group>
          <mesh position={[0, 0.125, 0]} receiveShadow material={getToonMaterial("#fbbf24")}>
            <boxGeometry args={[w - 0.12, 0.018, d - 0.12]} />
          </mesh>
          {/* Central rich gold-amber carpet hub */}
          <mesh position={[0, 0.134, 0]} receiveShadow material={getToonMaterial("#b45309")}>
            <boxGeometry args={[runnerW * 1.05, 0.016, runnerW * 1.05]} />
          </mesh>
          {hasN && (
            <mesh position={[0, 0.134, -armOffset]} material={getToonMaterial("#b45309")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasS && (
            <mesh position={[0, 0.134, armOffset]} material={getToonMaterial("#b45309")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasE && (
            <mesh position={[armOffset, 0.134, 0]} material={getToonMaterial("#b45309")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {hasW && (
            <mesh position={[-armOffset, 0.134, 0]} material={getToonMaterial("#b45309")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {/* Golden diamond inlay */}
          <mesh
            position={[0, 0.144, 0]}
            rotation={[0, Math.PI / 4, 0]}
            material={getToonMaterial("#fef08a")}
          >
            <boxGeometry args={[0.44, 0.012, 0.44]} />
          </mesh>

          {/* Occasional corner potted palm tucked neatly out of runner lanes */}
          {room.variant === 0 && (
            <group position={[w * 0.36, 0.12, -d * 0.36]}>
              <mesh position={[0, 0.16, 0]} castShadow material={getToonMaterial("#d97706")}>
                <cylinderGeometry args={[0.15, 0.11, 0.32, 8]} />
              </mesh>
              <mesh position={[0, 0.44, 0]} castShadow material={getToonMaterial("#22c55e")}>
                <dodecahedronGeometry args={[0.23, 0]} />
              </mesh>
            </group>
          )}
        </group>
      )}

      {/* Surrounding Architectural Hallway & Lobby Walls on edges bordering empty space (open next to rooms/lifts/stairs!) */}
      {isFlat && (wallN || wallE || wallS || wallW) && (() => {
        const wallColor = room.type === "lobby" ? "#fef3c7" : "#dbeafe";
        const trimColor = room.type === "lobby" ? "#b45309" : "#0f766e";
        const wallThick = 0.13;
        const inset = wallThick / 2 + 0.01;
        return (
          <group>
            {wallN && (
              <group position={[0, 0.12, -d / 2 + inset]}>
                <mesh
                  position={[0, hallwayWallH / 2, 0]}
                  castShadow
                  receiveShadow
                  material={getToonMaterial(wallColor)}
                >
                  <boxGeometry args={[w, hallwayWallH, wallThick]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.09, wallThick * 0.42]} material={getToonMaterial(trimColor)}>
                  <boxGeometry args={[w, 0.16, 0.04]} />
                </mesh>
              </group>
            )}
            {wallS && (
              <group position={[0, 0.12, d / 2 - inset]}>
                <mesh
                  position={[0, hallwayWallH / 2, 0]}
                  castShadow
                  receiveShadow
                  material={getToonMaterial(wallColor)}
                >
                  <boxGeometry args={[w, hallwayWallH, wallThick]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.09, -wallThick * 0.42]} material={getToonMaterial(trimColor)}>
                  <boxGeometry args={[w, 0.16, 0.04]} />
                </mesh>
              </group>
            )}
            {wallW && (
              <group position={[-w / 2 + inset, 0.12, 0]}>
                <mesh
                  position={[0, hallwayWallH / 2, 0]}
                  castShadow
                  receiveShadow
                  material={getToonMaterial(wallColor)}
                >
                  <boxGeometry args={[wallThick, hallwayWallH, d]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[wallThick * 0.42, 0.09, 0]} material={getToonMaterial(trimColor)}>
                  <boxGeometry args={[0.04, 0.16, d]} />
                </mesh>
              </group>
            )}
            {wallE && (
              <group position={[w / 2 - inset, 0.12, 0]}>
                <mesh
                  position={[0, hallwayWallH / 2, 0]}
                  castShadow
                  receiveShadow
                  material={getToonMaterial(wallColor)}
                >
                  <boxGeometry args={[wallThick, hallwayWallH, d]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[-wallThick * 0.42, 0.09, 0]} material={getToonMaterial(trimColor)}>
                  <boxGeometry args={[0.04, 0.16, d]} />
                </mesh>
              </group>
            )}
          </group>
        );
      })()}

      {/* Escalator / Stairs 1x1 — oriented toward adjacent corridor/lobby & ALWAYS shown across floors! */}
      {room.type === "stairs" && (
        <group rotation={[0, doorRotY, 0]}>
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
                    castShadow
                    receiveShadow
                    material={getToonMaterial(i % 2 === 0 ? "#cbd5e1" : "#94a3b8")}
                  >
                    <boxGeometry args={[flightW, tread, run + 0.02]} />
                  </mesh>
                ))}
                {/* Mid-level turning landing spanning both flights at the back of the stairwell */}
                <mesh
                  position={[0, landingTop - tread / 2, -d * 0.44 + landingDepth / 2]}
                  castShadow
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
                    castShadow
                    receiveShadow
                    material={getToonMaterial(i % 2 === 0 ? "#cbd5e1" : "#94a3b8")}
                  >
                    <boxGeometry args={[flightW, tread, run + 0.02]} />
                  </mesh>
                ))}
                {/* Central spine wall between the two flights */}
                <mesh
                  position={[0, landingTop / 2 + FLOOR_HEIGHT * 0.25, (zFront + zBack) / 2 + run / 2]}
                  material={getToonMaterial("#64748b")}
                >
                  <boxGeometry args={[0.06, landingTop + FLOOR_HEIGHT * 0.3, zFront - zBack + run]} />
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

      {/* Enclosed 2D Room Shell + Procedural Cartoon Furniture (oriented toward room.facing!) */}
      {!isFlat && room.type !== "stairs" && !isHelipad && (
        <group rotation={[0, doorRotY, 0]}>
          {/* Back wall (-Z in local room space) with comic ink outline */}
          <mesh
            position={[0, backWallH / 2 + 0.1, -innerD / 2 + 0.08]}
            castShadow
            receiveShadow
            material={getToonMaterial(backWallColor)}
          >
            <boxGeometry args={[innerW - 0.08, backWallH, 0.14]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>

          {/* Left & Right side walls with comic ink outline */}
          {[-innerW / 2 + 0.08, innerW / 2 - 0.08].map((sx, idx) => (
            <mesh
              key={idx}
              position={[sx, wallH / 2 + 0.1, 0]}
              castShadow
              receiveShadow
              material={getToonMaterial(sideWallColor)}
            >
              <boxGeometry args={[0.14, wallH, innerD - 0.08]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
          ))}

          {/* Front partition walls with wide doorway opening facing corridor (+Z) */}
          {room.type !== "carpark" && (
            <>
              <mesh
                position={[
                  -innerW / 2 + leftPartitionWidth / 2,
                  wallH * 0.42 + 0.1,
                  innerD / 2 - 0.08,
                ]}
                castShadow
                material={getToonMaterial(def.accentColor)}
              >
                <boxGeometry args={[leftPartitionWidth, wallH * 0.84, 0.12]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh
                position={[
                  innerW / 2 - rightPartitionWidth / 2,
                  wallH * 0.42 + 0.1,
                  innerD / 2 - 0.08,
                ]}
                castShadow
                material={getToonMaterial(def.accentColor)}
              >
                <boxGeometry args={[rightPartitionWidth, wallH * 0.84, 0.12]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh
                position={[doorOffset, 0.14, innerD / 2 - 0.08]}
                material={getToonMaterial(def.accentColor)}
              >
                <boxGeometry args={[doorwayWidth, 0.04, 0.28]} />
              </mesh>
            </>
          )}

          {/* CAR PARK (2x2) interior: 4 bay stripes, wheel stops, safety pillars */}
          {room.type === "carpark" && (
            <group>
              <mesh position={[0, 0.13, 0]}>
                <boxGeometry args={[0.08, 0.015, innerD - 0.5]} />
                <meshBasicMaterial color="#facc15" />
              </mesh>
              <mesh position={[0, 0.13, 0]}>
                <boxGeometry args={[innerW - 0.5, 0.015, 0.08]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
              {[-innerW * 0.25, innerW * 0.25].map((wx, i) => (
                <mesh
                  key={i}
                  position={[wx, 0.18, -innerD * 0.36]}
                  material={getToonMaterial("#facc15")}
                >
                  <boxGeometry args={[0.9, 0.12, 0.14]} />
                </mesh>
              ))}
              {[-innerW / 2 + 0.26, innerW / 2 - 0.26].map((px, i) => (
                <mesh
                  key={i}
                  position={[px, 0.55, innerD / 2 - 0.22]}
                  castShadow
                  material={getToonMaterial("#facc15")}
                >
                  <cylinderGeometry args={[0.12, 0.12, 0.9, 8]} />
                </mesh>
              ))}
              <mesh position={[0, backWallH - 0.12, -innerD / 2 + 0.24]}>
                <boxGeometry args={[innerW * 0.55, 0.09, 0.14]} />
                <meshStandardMaterial
                  color="#e0f2fe"
                  emissive="#38bdf8"
                  emissiveIntensity={0.75}
                />
              </mesh>
            </group>
          )}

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

          {/* FOOD COURT / CAFE (2x2) interior: counter, round tables, colorful stools */}
          {room.type === "foodcourt" && (
            <group>
              <mesh
                position={[0, 0.48, -innerD * 0.3]}
                castShadow
                material={getToonMaterial("#f97316")}
              >
                <boxGeometry args={[innerW * 0.72, 0.72, 0.55]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[0, backWallH * 0.68, -innerD / 2 + 0.19]}>
                <boxGeometry args={[innerW * 0.52, 0.42, 0.06]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive="#fb923c"
                  emissiveIntensity={0.25 + nightGlow * 0.45}
                />
              </mesh>
              {[-innerW * 0.22, innerW * 0.22].map((tx, i) => (
                <group key={i} position={[tx, 0.12, innerD * 0.12]}>
                  <mesh position={[0, 0.38, 0]} castShadow material={getToonMaterial("#fff7ed")}>
                    <cylinderGeometry args={[0.42, 0.42, 0.08, 12]} />
                  </mesh>
                  <mesh position={[0, 0.19, 0]} material={getToonMaterial("#475569")}>
                    <cylinderGeometry args={[0.07, 0.12, 0.38, 8]} />
                  </mesh>
                  {[-0.48, 0.48].map((sx, j) => (
                    <mesh
                      key={j}
                      position={[sx, 0.2, 0]}
                      castShadow
                      material={getToonMaterial((i + j) % 2 === 0 ? "#fb7185" : "#38bdf8")}
                    >
                      <cylinderGeometry args={[0.14, 0.14, 0.36, 8]} />
                    </mesh>
                  ))}
                </group>
              ))}
            </group>
          )}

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

          {/* RESIDENTIAL CONDO (3x2) interior: bedroom, sofa, rug, glowing warm floor lamp */}
          {room.type === "residential" && (
            <group>
              <mesh position={[innerW * 0.18, 0.13, 0.06]} material={getToonMaterial(resTheme.rug)}>
                <boxGeometry args={[1.65, 0.02, 1.25]} />
              </mesh>
              <group position={[-innerW * 0.26, 0.12, -innerD * 0.16]}>
                <mesh
                  position={[0, 0.22, 0]}
                  castShadow
                  material={getToonMaterial(resTheme.fabric)}
                >
                  <boxGeometry args={[1.35, 0.36, 1.55]} />
                </mesh>
                <mesh position={[0, 0.44, -0.52]} material={getToonMaterial("#ffffff")}>
                  <boxGeometry args={[1.1, 0.16, 0.36]} />
                </mesh>
              </group>
              <group position={[innerW * 0.2, 0.12, -innerD * 0.24]}>
                <mesh
                  position={[0, 0.24, 0]}
                  castShadow
                  material={getToonMaterial(resTheme.accent)}
                >
                  <boxGeometry args={[1.45, 0.38, 0.62]} />
                </mesh>
                <mesh
                  position={[0, 0.46, -0.22]}
                  castShadow
                  material={getToonMaterial(resTheme.accent)}
                >
                  <boxGeometry args={[1.45, 0.32, 0.18]} />
                </mesh>
              </group>
              <group position={[innerW * 0.39, 0.12, -innerD * 0.28]}>
                <mesh position={[0, 0.45, 0]} material={getToonMaterial("#78350f")}>
                  <cylinderGeometry args={[0.04, 0.06, 0.88, 6]} />
                </mesh>
                <mesh position={[0, 0.92, 0]}>
                  <coneGeometry args={[0.24, 0.28, 10]} />
                  <meshStandardMaterial
                    color="#fef08a"
                    emissive="#fbbf24"
                    emissiveIntensity={0.35 + nightGlow * 1.15}
                  />
                </mesh>
              </group>
            </group>
          )}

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

          {/* POWER & HVAC PLANT (2x2) interior: generator chassis, glowing coils & spinning cooling fan */}
          {room.type === "utility" && (
            <group>
              <mesh
                position={[-innerW * 0.16, 0.56, -innerD * 0.1]}
                castShadow
                material={getToonMaterial("#059669")}
              >
                <boxGeometry args={[innerW * 0.44, 0.92, innerD * 0.52]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              {[-innerD * 0.22, innerD * 0.14].map((cz, i) => (
                <mesh key={i} position={[innerW * 0.24, 0.52, cz]} castShadow>
                  <cylinderGeometry args={[0.26, 0.26, 0.84, 10]} />
                  <meshStandardMaterial
                    color="#34d399"
                    emissive="#10b981"
                    emissiveIntensity={0.75 + nightGlow * 0.6}
                  />
                </mesh>
              ))}
              <mesh
                position={[-innerW * 0.16, 1.06, -innerD * 0.1]}
                material={getToonMaterial("#facc15")}
              >
                <cylinderGeometry args={[0.42, 0.46, 0.12, 12]} />
              </mesh>
              <group ref={utilFanRef} position={[-innerW * 0.16, 1.14, -innerD * 0.1]}>
                <mesh material={getToonMaterial("#1e293b")}>
                  <boxGeometry args={[0.72, 0.05, 0.12]} />
                </mesh>
                <mesh material={getToonMaterial("#1e293b")}>
                  <boxGeometry args={[0.12, 0.05, 0.72]} />
                </mesh>
              </group>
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

          {/* HOTEL RESTAURANT (3x2): white-linen round dining tables, warm candle centerpieces, chef bar & golden chandelier */}
          {room.type === "hotel_restaurant" && (
            <group>
              {/* Rich warm terracotta carpet */}
              <mesh position={[0, 0.13, 0]} material={getToonMaterial("#9a3412")}>
                <boxGeometry args={[innerW * 0.86, 0.02, innerD * 0.78]} />
              </mesh>
              {/* Chef service bar along back wall */}
              <mesh position={[0, 0.54, -innerD * 0.34]} castShadow material={getToonMaterial("#78350f")}>
                <boxGeometry args={[innerW * 0.74, 0.82, 0.46]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh position={[0, 0.97, -innerD * 0.34]} material={getToonMaterial("#fef3c7")}>
                <boxGeometry args={[innerW * 0.78, 0.06, 0.52]} />
              </mesh>
              {/* 4 white-cloth round dining tables with glowing candles */}
              {[
                [-innerW * 0.28, -innerD * 0.02],
                [0, -innerD * 0.02],
                [innerW * 0.28, -innerD * 0.02],
                [-innerW * 0.14, innerD * 0.24],
                [innerW * 0.16, innerD * 0.24],
              ].map(([tx, tz], idx) => (
                <group key={`rtbl-${idx}`} position={[tx, 0.14, tz]}>
                  <mesh position={[0, 0.3, 0]} material={getToonMaterial("#78350f")}>
                    <cylinderGeometry args={[0.08, 0.16, 0.52, 8]} />
                  </mesh>
                  <mesh position={[0, 0.58, 0]} castShadow material={getToonMaterial("#fffbeb")}>
                    <cylinderGeometry args={[0.48, 0.44, 0.14, 12]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  {/* Warm glowing table candle */}
                  <mesh position={[0, 0.72, 0]}>
                    <cylinderGeometry args={[0.06, 0.06, 0.16, 8]} />
                    <meshStandardMaterial
                      color="#fef08a"
                      emissive="#f59e0b"
                      emissiveIntensity={0.6 + nightGlow * 1.2}
                    />
                  </mesh>
                </group>
              ))}
            </group>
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

          {/* METRO STATION (4x2, B2): recessed track trench, steel rails & wooden ties, yellow safety edge, turnstiles, glowing METRO sign & animated 3-car Subway Train! */}
          {room.type === "metro" && (
            <group>
              {/* Recessed dark track gravel trench along back (-Z) */}
              <mesh position={[0, 0.125, -innerD * 0.26]} material={getToonMaterial("#0f172a")}>
                <boxGeometry args={[innerW - 0.3, 0.04, innerD * 0.44]} />
              </mesh>
              {/* Wooden railway ties across the trench */}
              {Array.from({ length: 12 }).map((_, idx) => {
                const tx = ((idx - 5.5) / 11) * (innerW - 0.8);
                return (
                  <mesh
                    key={`tie-${idx}`}
                    position={[tx, 0.155, -innerD * 0.26]}
                    material={getToonMaterial("#78350f")}
                  >
                    <boxGeometry args={[0.24, 0.04, 1.18]} />
                  </mesh>
                );
              })}
              {/* Twin gleaming steel rails */}
              {[-innerD * 0.34, -innerD * 0.18].map((rz, idx) => (
                <mesh key={`rail-${idx}`} position={[0, 0.19, rz]} material={getToonMaterial("#cbd5e1")}>
                  <boxGeometry args={[innerW - 0.34, 0.06, 0.08]} />
                </mesh>
              ))}

              {/* Dark Tunnel Portals framed on left & right walls over the track */}
              {[-innerW / 2 + 0.19, innerW / 2 - 0.19].map((tx, idx) => (
                <group key={`portal-${idx}`} position={[tx, 0.82, -innerD * 0.26]}>
                  <mesh material={getToonMaterial("#020617")}>
                    <boxGeometry args={[0.08, 1.32, 1.38]} />
                  </mesh>
                  <mesh position={[0, 0.68, 0]} material={getToonMaterial("#facc15")}>
                    <boxGeometry args={[0.12, 0.1, 1.48]} />
                  </mesh>
                </group>
              ))}

              {/* Raised Boarding Platform along front (+Z) with bold yellow tactile safety stripe */}
              <mesh
                position={[0, 0.22, innerD * 0.22]}
                receiveShadow
                castShadow
                material={getToonMaterial("#475569")}
              >
                <boxGeometry args={[innerW - 0.3, 0.22, innerD * 0.5]} />
              </mesh>
              <mesh position={[0, 0.338, -innerD * 0.01]} material={getToonMaterial("#facc15")}>
                <boxGeometry args={[innerW - 0.32, 0.025, 0.24]} />
              </mesh>

              {/* 3 Ticket Turnstile Gates across the concourse */}
              {[-innerW * 0.26, 0, innerW * 0.26].map((gx, idx) => (
                <group key={`gate-${idx}`} position={[gx, 0.33, innerD * 0.26]}>
                  <mesh position={[-0.34, 0.34, 0]} castShadow material={getToonMaterial("#1e3a8a")}>
                    <boxGeometry args={[0.18, 0.66, 0.58]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  <mesh position={[0.34, 0.34, 0]} castShadow material={getToonMaterial("#1e3a8a")}>
                    <boxGeometry args={[0.18, 0.66, 0.58]} />
                    <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                  </mesh>
                  {/* Glowing emerald entry arrow indicator */}
                  <mesh position={[-0.34, 0.69, 0.18]}>
                    <boxGeometry args={[0.14, 0.06, 0.14]} />
                    <meshStandardMaterial
                      color="#34d399"
                      emissive="#10b981"
                      emissiveIntensity={0.95 + nightGlow * 0.4}
                    />
                  </mesh>
                  {/* Red acrylic barrier flaps */}
                  <mesh position={[-0.14, 0.38, 0]} material={getToonMaterial("#ef4444")}>
                    <boxGeometry args={[0.24, 0.28, 0.06]} />
                  </mesh>
                  <mesh position={[0.14, 0.38, 0]} material={getToonMaterial("#ef4444")}>
                    <boxGeometry args={[0.24, 0.28, 0.06]} />
                  </mesh>
                </group>
              ))}

              {/* Glowing Blue METRO Illuminated Station Sign on back wall */}
              <group position={[0, backWallH * 0.74, -innerD / 2 + 0.22]}>
                <mesh castShadow material={getToonMaterial("#1e3a8a")}>
                  <boxGeometry args={[2.6, 0.74, 0.14]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {metroSignTex && (
                  <mesh position={[0, 0, 0.08]}>
                    <planeGeometry args={[2.35, 0.62]} />
                    <meshBasicMaterial map={metroSignTex} transparent />
                  </mesh>
                )}
                {/* Glowing sky-blue station strip light beneath sign */}
                <mesh position={[0, -0.44, 0.04]}>
                  <boxGeometry args={[innerW * 0.78, 0.08, 0.08]} />
                  <meshStandardMaterial
                    color="#7dd3fc"
                    emissive="#38bdf8"
                    emissiveIntensity={0.85 + nightGlow * 0.65}
                  />
                </mesh>
              </group>

              {/* Animated Colorful 3-Car Cartoon Subway Train gliding into the B2 platform! */}
              <group ref={metroTrainRef} position={[0, 0.23, -innerD * 0.26]} visible={false}>
                {[-2.35, 0, 2.35].map((cx, idx) => (
                  <group key={`car-${idx}`} position={[cx, 0, 0]}>
                    {/* Streamlined cobalt-blue & silver subway car body */}
                    <mesh position={[0, 0.52, 0]} castShadow material={getToonMaterial("#2563eb")}>
                      <boxGeometry args={[2.12, 0.94, 0.96]} />
                      <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                    </mesh>
                    {/* Crisp silver roof crown + AC pod */}
                    <mesh position={[0, 1.01, 0]} material={getToonMaterial("#e2e8f0")}>
                      <boxGeometry args={[2.02, 0.1, 0.84]} />
                    </mesh>
                    <mesh position={[0, 1.09, 0]} material={getToonMaterial("#64748b")}>
                      <boxGeometry args={[0.76, 0.08, 0.52]} />
                    </mesh>
                    {/* Golden-yellow racing stripe along front platform face */}
                    <mesh position={[0, 0.3, 0.49]} material={getToonMaterial("#facc15")}>
                      <boxGeometry args={[2.14, 0.14, 0.03]} />
                    </mesh>
                    {/* 3 illuminated warm passenger windows along front face */}
                    {[-0.64, 0, 0.64].map((wx, wIdx) => (
                      <mesh key={`win-${wIdx}`} position={[wx, 0.64, 0.49]}>
                        <boxGeometry args={[0.46, 0.34, 0.03]} />
                        <meshStandardMaterial
                          color="#fef9c3"
                          emissive="#fde047"
                          emissiveIntensity={0.85 + nightGlow * 0.6}
                        />
                      </mesh>
                    ))}
                    {/* Dark rubber coupler linking cars */}
                    {idx < 2 && (
                      <mesh position={[1.18, 0.48, 0]} material={getToonMaterial("#1e293b")}>
                        <boxGeometry args={[0.26, 0.72, 0.74]} />
                      </mesh>
                    )}
                    {/* Lead car glowing headlights (+X) */}
                    {idx === 2 && (
                      <>
                        <mesh position={[1.08, 0.34, -0.26]}>
                          <boxGeometry args={[0.06, 0.16, 0.18]} />
                          <meshStandardMaterial
                            color="#fef9c3"
                            emissive="#fef08a"
                            emissiveIntensity={1.8}
                          />
                        </mesh>
                        <mesh position={[1.08, 0.34, 0.26]}>
                          <boxGeometry args={[0.06, 0.16, 0.18]} />
                          <meshStandardMaterial
                            color="#fef9c3"
                            emissive="#fef08a"
                            emissiveIntensity={1.8}
                          />
                        </mesh>
                      </>
                    )}
                    {/* Tail car glowing red taillights (-X) */}
                    {idx === 0 && (
                      <>
                        <mesh position={[-1.08, 0.34, -0.26]}>
                          <boxGeometry args={[0.06, 0.14, 0.16]} />
                          <meshStandardMaterial
                            color="#f87171"
                            emissive="#ef4444"
                            emissiveIntensity={1.4}
                          />
                        </mesh>
                        <mesh position={[-1.08, 0.34, 0.26]}>
                          <boxGeometry args={[0.06, 0.14, 0.16]} />
                          <meshStandardMaterial
                            color="#f87171"
                            emissive="#ef4444"
                            emissiveIntensity={1.4}
                          />
                        </mesh>
                      </>
                    )}
                  </group>
                ))}
              </group>
            </group>
          )}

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
      )}

      {/* Automatic Nighttime Interior Lighting — warm indoor lights switch ON at dusk/night! */}
      {nightGlow > 0.12 && room.connected && !isHelipad && !room.vacant && (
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
          {!isFlat && room.type !== "stairs" && (
            <mesh position={[0, backWallH - 0.08, 0]}>
              <boxGeometry args={[Math.min(w * 0.55, 2.4), 0.08, 0.24]} />
              <meshStandardMaterial
                color="#fffbeb"
                emissive={room.type === "commercial" ? "#bae6fd" : "#fde047"}
                emissiveIntensity={0.6 + nightGlow * 1.4}
              />
            </mesh>
          )}
        </group>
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
            position={[0, (isHelipad ? 0.5 : wallH) * 0.52, 0]}
            scale={[w - 0.06, (isHelipad ? 0.5 : wallH) * 0.98, d - 0.06]}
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
        </group>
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
});

/**
 * Left-edge crisp 3D floor number markers (B2..top) for instant spatial orientation.
 */
function FloorNumberMarkers({
  builtFloors,
  activeFloor,
  cutawayEnabled,
}: {
  builtFloors: number[];
  activeFloor: number;
  cutawayEnabled: boolean;
}) {
  const floors = useMemo(() => {
    const set = new Set<number>(builtFloors);
    set.add(activeFloor);
    return Array.from(set)
      .filter((f) => (!cutawayEnabled ? true : f <= activeFloor))
      .sort((a, b) => a - b);
  }, [builtFloors, activeFloor, cutawayEnabled]);

  return (
    <group position={[-TOWER_WIDTH / 2 - 1.15, 0, TOWER_DEPTH / 2 - 0.8]}>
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

/**
 * Exterior Building Walls, Panoramic Curtain-Wall Windows, Corner Pilasters, Spandrel Trims & Rooftop Crown.
 * Renders for BOTH Full Tower mode AND Floor Cutaway mode (showing cutaway exterior walls & glass windows
 * on the displaying activeFloor so it always reads as a real enclosed building floor!).
 */
function TowerStructureSlabs({
  maxBuiltFloor,
  activeFloor,
  cutawayEnabled,
  nightGlow,
}: {
  maxBuiltFloor: number;
  activeFloor: number;
  cutawayEnabled: boolean;
  nightGlow: number;
}) {
  const beaconMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame(({ clock }) => {
    if (beaconMatRef.current) {
      const pulse = 0.75 + Math.sin(clock.getElapsedTime() * 4.5) * 0.65;
      beaconMatRef.current.emissiveIntensity = Math.max(0.2, pulse);
    }
  });

  const halfW = TOWER_WIDTH / 2;
  const halfD = TOWER_DEPTH / 2;
  const glassOffset = 0.14;
  const mullionOffsets = [-6.6, -2.2, 2.2, 6.6];

  // Translucent sky-glass panel properties (warm golden sheen at night)
  const glassColor = nightGlow > 0.4 ? "#fde68a" : "#7dd3fc";
  const glassEmissive = "#fbbf24";
  const glassEmissiveIntensity = nightGlow * 0.48;
  const glassOpacity = 0.2 + nightGlow * 0.1;

  // Basement cutaway retaining walls when displaying B1 / B2
  if (cutawayEnabled && activeFloor < 0) {
    const baseY = floorToWorldY(activeFloor);
    const wallH = FLOOR_HEIGHT * 0.7;
    return (
      <group position={[0, baseY, 0]}>
        {/* North, West, East concrete basement retaining walls (South stays open for cutaway view) */}
        <mesh
          position={[0, wallH / 2, -halfD - glassOffset]}
          receiveShadow
          material={getToonMaterial("#475569")}
        >
          <boxGeometry args={[TOWER_WIDTH + 0.36, wallH, 0.2]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh
          position={[-halfW - glassOffset, wallH / 2, 0]}
          receiveShadow
          material={getToonMaterial("#475569")}
        >
          <boxGeometry args={[0.2, wallH, TOWER_DEPTH + 0.36]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh
          position={[halfW + glassOffset, wallH / 2, 0]}
          receiveShadow
          material={getToonMaterial("#475569")}
        >
          <boxGeometry args={[0.2, wallH, TOWER_DEPTH + 0.36]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
      </group>
    );
  }

  const topFloor = cutawayEnabled ? Math.max(0, activeFloor) : Math.max(0, maxBuiltFloor);
  // In cutaway mode, slice the active displaying floor cleanly to 72% height so walls & windows show clearly without hiding interiors
  const facadeHeight = cutawayEnabled
    ? topFloor * FLOOR_HEIGHT + FLOOR_HEIGHT * 0.72
    : (topFloor + 1) * FLOOR_HEIGHT;
  const facadeCenterY = facadeHeight / 2;
  const aboveGroundFloors = topFloor + 1;

  const spandrelFloors: number[] = [];
  for (let f = 0; f <= (cutawayEnabled ? topFloor : topFloor + 1); f++) {
    spandrelFloors.push(f);
  }

  // Displaying floor knee-wall & panoramic window ribbon dimensions
  const sliceBaseY = floorToWorldY(topFloor);
  const kneeWallH = 0.56;
  const windowRibbonH = FLOOR_HEIGHT * 0.72 - kneeWallH;

  return (
    <group>
      {/* 4 Sleek Architectural Corner Pilasters with Comic Ink Outlines */}
      {[
        [-halfW - 0.12, -halfD - 0.12],
        [halfW + 0.12, -halfD - 0.12],
        [-halfW - 0.12, halfD + 0.12],
        [halfW + 0.12, halfD + 0.12],
      ].map(([cx, cz], idx) => (
        <mesh
          key={`pilaster-${idx}`}
          position={[cx, facadeCenterY, cz]}
          castShadow
          receiveShadow
          material={getToonMaterial(CARTOON_PALETTE.trimCream)}
        >
          <boxGeometry args={[0.42, facadeHeight + 0.12, 0.42]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
      ))}

      {/* Horizontal Floor Spandrel Trims wrapping all 4 faces */}
      {spandrelFloors.map((f) => {
        const sy = floorToWorldY(f) - 0.02;
        return (
          <group key={`spandrel-${f}`} position={[0, sy, 0]}>
            <mesh
              position={[0, 0, -halfD - glassOffset]}
              material={getToonMaterial(CARTOON_PALETTE.trimCream)}
            >
              <boxGeometry args={[TOWER_WIDTH + 0.36, 0.22, 0.16]} />
            </mesh>
            <mesh
              position={[0, 0, halfD + glassOffset]}
              material={getToonMaterial(CARTOON_PALETTE.trimCream)}
            >
              <boxGeometry args={[TOWER_WIDTH + 0.36, 0.22, 0.16]} />
            </mesh>
            <mesh
              position={[-halfW - glassOffset, 0, 0]}
              material={getToonMaterial(CARTOON_PALETTE.trimCream)}
            >
              <boxGeometry args={[0.16, 0.22, TOWER_DEPTH + 0.36]} />
            </mesh>
            <mesh
              position={[halfW + glassOffset, 0, 0]}
              material={getToonMaterial(CARTOON_PALETTE.trimCream)}
            >
              <boxGeometry args={[0.16, 0.22, TOWER_DEPTH + 0.36]} />
            </mesh>
          </group>
        );
      })}

      {/* Displaying Floor Exterior Knee-Walls (North, West, East, plus flanking South walls on upper floors) */}
      {cutawayEnabled && (
        <group position={[0, sliceBaseY + kneeWallH / 2, 0]}>
          {/* North exterior knee-wall */}
          <mesh
            position={[0, 0, -halfD - glassOffset]}
            castShadow
            receiveShadow
            material={getToonMaterial(CARTOON_PALETTE.trimCream)}
          >
            <boxGeometry args={[TOWER_WIDTH + 0.24, kneeWallH, 0.18]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* West exterior knee-wall */}
          <mesh
            position={[-halfW - glassOffset, 0, 0]}
            castShadow
            receiveShadow
            material={getToonMaterial(CARTOON_PALETTE.trimCream)}
          >
            <boxGeometry args={[0.18, kneeWallH, TOWER_DEPTH + 0.24]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* East exterior knee-wall */}
          <mesh
            position={[halfW + glassOffset, 0, 0]}
            castShadow
            receiveShadow
            material={getToonMaterial(CARTOON_PALETTE.trimCream)}
          >
            <boxGeometry args={[0.18, kneeWallH, TOWER_DEPTH + 0.24]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* South exterior knee-wall (leaves Ground entrance open at center cols 4..5!) */}
          {topFloor > 0 ? (
            <mesh
              position={[0, 0, halfD + glassOffset]}
              castShadow
              receiveShadow
              material={getToonMaterial(CARTOON_PALETTE.trimCream)}
            >
              <boxGeometry args={[TOWER_WIDTH + 0.24, kneeWallH * 0.78, 0.16]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
          ) : (
            <>
              <mesh
                position={[-halfW * 0.56, 0, halfD + glassOffset]}
                castShadow
                material={getToonMaterial(CARTOON_PALETTE.trimCream)}
              >
                <boxGeometry args={[TOWER_WIDTH * 0.44, kneeWallH * 0.78, 0.16]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
              <mesh
                position={[halfW * 0.56, 0, halfD + glassOffset]}
                castShadow
                material={getToonMaterial(CARTOON_PALETTE.trimCream)}
              >
                <boxGeometry args={[TOWER_WIDTH * 0.44, kneeWallH * 0.78, 0.16]} />
                <Edges color={INK_OUTLINE_COLOR} threshold={15} />
              </mesh>
            </>
          )}
          {/* Crisp top window frame rail along the sliced displaying floor */}
          <mesh
            position={[0, windowRibbonH + kneeWallH / 2, -halfD - glassOffset]}
            material={getToonMaterial("#334155")}
          >
            <boxGeometry args={[TOWER_WIDTH + 0.26, 0.08, 0.12]} />
          </mesh>
          <mesh
            position={[-halfW - glassOffset, windowRibbonH + kneeWallH / 2, 0]}
            material={getToonMaterial("#334155")}
          >
            <boxGeometry args={[0.12, 0.08, TOWER_DEPTH + 0.26]} />
          </mesh>
          <mesh
            position={[halfW + glassOffset, windowRibbonH + kneeWallH / 2, 0]}
            material={getToonMaterial("#334155")}
          >
            <boxGeometry args={[0.12, 0.08, TOWER_DEPTH + 0.26]} />
          </mesh>
          {topFloor > 0 && (
            <mesh
              position={[0, windowRibbonH + kneeWallH / 2, halfD + glassOffset]}
              material={getToonMaterial("#334155")}
            >
              <boxGeometry args={[TOWER_WIDTH + 0.26, 0.08, 0.12]} />
            </mesh>
          )}
        </group>
      )}

      {/* Sleek Vertical Facade Mullions */}
      {mullionOffsets.map((offset, idx) => (
        <group key={`mullion-${idx}`}>
          {/* North & South */}
          <mesh
            position={[offset, facadeCenterY, -halfD - glassOffset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.09, facadeHeight, 0.09]} />
          </mesh>
          {aboveGroundFloors > 1 && (
            <mesh
              position={[
                offset,
                FLOOR_HEIGHT + (facadeHeight - FLOOR_HEIGHT) / 2,
                halfD + glassOffset,
              ]}
              material={getToonMaterial("#cbd5e1")}
            >
              <boxGeometry args={[0.09, Math.max(0.2, facadeHeight - FLOOR_HEIGHT), 0.09]} />
            </mesh>
          )}
          {/* West & East */}
          <mesh
            position={[-halfW - glassOffset, facadeCenterY, offset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.09, facadeHeight, 0.09]} />
          </mesh>
          <mesh
            position={[halfW + glassOffset, facadeCenterY, offset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.09, facadeHeight, 0.09]} />
          </mesh>
        </group>
      ))}

      {/* Translucent Tinted Sky-Glass Curtain-Wall Windows (interiors remain clearly visible!) */}
      {/* North face */}
      <mesh position={[0, facadeCenterY, -halfD - glassOffset + 0.02]}>
        <boxGeometry args={[TOWER_WIDTH, Math.max(0.2, facadeHeight - 0.12), 0.05]} />
        <meshStandardMaterial
          color={glassColor}
          emissive={glassEmissive}
          emissiveIntensity={glassEmissiveIntensity}
          transparent
          opacity={glassOpacity}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>
      {/* West face */}
      <mesh position={[-halfW - glassOffset + 0.02, facadeCenterY, 0]}>
        <boxGeometry args={[0.05, Math.max(0.2, facadeHeight - 0.12), TOWER_DEPTH]} />
        <meshStandardMaterial
          color={glassColor}
          emissive={glassEmissive}
          emissiveIntensity={glassEmissiveIntensity}
          transparent
          opacity={glassOpacity}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>
      {/* East face */}
      <mesh position={[halfW + glassOffset - 0.02, facadeCenterY, 0]}>
        <boxGeometry args={[0.05, Math.max(0.2, facadeHeight - 0.12), TOWER_DEPTH]} />
        <meshStandardMaterial
          color={glassColor}
          emissive={glassEmissive}
          emissiveIntensity={glassEmissiveIntensity}
          transparent
          opacity={glassOpacity}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>
      {/* South face windows: flanking storefront windows on Ground Floor + full panoramic glazing above */}
      {cutawayEnabled && topFloor === 0 && (
        <>
          <mesh
            position={[
              -halfW * 0.56,
              kneeWallH + windowRibbonH / 2,
              halfD + glassOffset - 0.02,
            ]}
          >
            <boxGeometry args={[TOWER_WIDTH * 0.44, Math.max(0.2, windowRibbonH - 0.06), 0.05]} />
            <meshStandardMaterial
              color={glassColor}
              emissive={glassEmissive}
              emissiveIntensity={glassEmissiveIntensity}
              transparent
              opacity={glassOpacity * 0.85}
              roughness={0.15}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
          <mesh
            position={[
              halfW * 0.56,
              kneeWallH + windowRibbonH / 2,
              halfD + glassOffset - 0.02,
            ]}
          >
            <boxGeometry args={[TOWER_WIDTH * 0.44, Math.max(0.2, windowRibbonH - 0.06), 0.05]} />
            <meshStandardMaterial
              color={glassColor}
              emissive={glassEmissive}
              emissiveIntensity={glassEmissiveIntensity}
              transparent
              opacity={glassOpacity * 0.85}
              roughness={0.15}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
        </>
      )}
      {aboveGroundFloors > 1 && (
        <mesh
          position={[
            0,
            FLOOR_HEIGHT + (facadeHeight - FLOOR_HEIGHT) / 2,
            halfD + glassOffset - 0.02,
          ]}
        >
          <boxGeometry
            args={[TOWER_WIDTH, Math.max(0.2, facadeHeight - FLOOR_HEIGHT - 0.12), 0.05]}
          />
          <meshStandardMaterial
            color={glassColor}
            emissive={glassEmissive}
            emissiveIntensity={glassEmissiveIntensity}
            transparent
            opacity={glassOpacity * 0.85}
            roughness={0.15}
            metalness={0.1}
            depthWrite={false}
          />
        </mesh>
      )}
      {/* Welcoming Ground Floor South Main Entrance Doorway & Canopy */}
      <group position={[colToWorldX(4), 0, halfD + 0.1]}>
        {/* Brushed gold doorway arch frame around main entrance (col 4, row 9) */}
        <mesh position={[-TILE_SIZE * 0.52, FLOOR_HEIGHT * 0.42, 0]} material={getToonMaterial("#f59e0b")}>
          <boxGeometry args={[0.16, FLOOR_HEIGHT * 0.84, 0.22]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh position={[TILE_SIZE * 0.52, FLOOR_HEIGHT * 0.42, 0]} material={getToonMaterial("#f59e0b")}>
          <boxGeometry args={[0.16, FLOOR_HEIGHT * 0.84, 0.22]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        {/* Open sliding glass entrance door wings */}
        {[-TILE_SIZE * 0.38, TILE_SIZE * 0.38].map((dx, i) => (
          <mesh key={`mdoor-${i}`} position={[dx, FLOOR_HEIGHT * 0.38, 0.02]}>
            <boxGeometry args={[0.36, FLOOR_HEIGHT * 0.74, 0.06]} />
            <meshStandardMaterial
              color="#7dd3fc"
              emissive="#38bdf8"
              emissiveIntensity={0.25 + nightGlow * 0.65}
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
        ))}
        {/* Welcome threshold mat right at the main door */}
        <mesh position={[0, 0.04, 0.26]} material={getToonMaterial("#b45309")}>
          <boxGeometry args={[TILE_SIZE * 0.92, 0.04, 0.56]} />
        </mesh>
      </group>
      {(!cutawayEnabled || activeFloor >= 1) && (
        <mesh
          position={[colToWorldX(4), FLOOR_HEIGHT - 0.12, halfD + 0.65]}
          castShadow
          material={getToonMaterial("#f59e0b")}
        >
          <boxGeometry args={[TILE_SIZE * 2.2, 0.18, 1.15]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
      )}

      {/* Rooftop Parapet Crown & Blinking Aviation Beacon (Full Tower mode only) */}
      {!cutawayEnabled && (
        <group position={[0, floorToWorldY(topFloor + 1), 0]}>
          {/* Main crown cornice slab */}
          <mesh
            position={[0, 0.18, 0]}
            castShadow
            receiveShadow
            material={getToonMaterial(CARTOON_PALETTE.trimCream)}
          >
            <boxGeometry args={[TOWER_WIDTH + 0.72, 0.36, TOWER_DEPTH + 0.72]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* Stylized rooftop accent band */}
          <mesh position={[0, 0.44, 0]} castShadow material={getToonMaterial("#38bdf8")}>
            <boxGeometry args={[TOWER_WIDTH - 0.8, 0.18, TOWER_DEPTH - 0.8]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* Rooftop spire */}
          <mesh
            position={[0, 1.6, -TOWER_DEPTH * 0.25]}
            castShadow
            material={getToonMaterial("#64748b")}
          >
            <cylinderGeometry args={[0.1, 0.26, 2.3, 8]} />
          </mesh>
          <mesh position={[0, 2.84, -TOWER_DEPTH * 0.25]}>
            <sphereGeometry args={[0.22, 10, 10]} />
            <meshStandardMaterial
              ref={beaconMatRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.2}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Leave real openings for lift wells AND stairwells rising from the floor below! */
function FloorSlab({
  floor,
  activeFloor,
  lifts,
  rooms,
}: {
  floor: number;
  activeFloor: number;
  lifts: LiftShaft[];
  rooms: RoomInstance[];
}) {
  const holeCells = new Set<string>();
  for (const shaft of lifts) {
    if (shaft.minFloor <= floor && shaft.maxFloor >= floor) {
      holeCells.add(`${shaft.col},${shaft.row}`);
    }
  }
  for (const room of rooms) {
    if (room.type === "stairs" && room.floor === floor - 1) {
      holeCells.add(`${room.col},${room.row}`);
    }
  }
  const holesKey = Array.from(holeCells).sort().join(";");
  const geometry = useMemo(() => {
    const halfWidth = TOWER_WIDTH / 2 + 0.09;
    const halfDepth = TOWER_DEPTH / 2 + 0.09;
    const shape = new THREE.Shape();
    shape.moveTo(-halfWidth, -halfDepth);
    shape.lineTo(halfWidth, -halfDepth);
    shape.lineTo(halfWidth, halfDepth);
    shape.lineTo(-halfWidth, halfDepth);
    shape.closePath();
    for (const cell of holesKey.split(";").filter(Boolean)) {
      const [col, row] = cell.split(",").map(Number);
      const x = colToWorldX(col);
      const y = -rowToWorldZ(row);
      const half = (TILE_SIZE - 0.12) / 2;
      const hole = new THREE.Path();
      hole.moveTo(x - half, y - half);
      hole.lineTo(x - half, y + half);
      hole.lineTo(x + half, y + half);
      hole.lineTo(x + half, y - half);
      hole.closePath();
      shape.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
  }, [holesKey]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      geometry={geometry}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, floorToWorldY(floor) - 0.1, 0]}
      receiveShadow
      material={getToonMaterial(
        floor < 0 ? "#475569" : floor === activeFloor ? "#e2e8f0" : "#cbd5e1",
      )}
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
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);

  // Quantize nightGlow slightly so rooms don't re-render every frame unnecessarily
  const nightGlow = Math.round(getSkyPalette(timeMinutes).nightGlow * 10) / 10;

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

  const doorOffsets = useMemo(
    () =>
      new Map(
        rooms.map((room) => {
          if (ROOM_DEFS[room.type].walkable) return [room.id, 0] as const;
          const door = getRoomDoor(room, rooms);
          if (!door) return [room.id, 0] as const;
          const dx = (door.col - room.col - (room.width - 1) / 2) * TILE_SIZE;
          const dz = (door.row - room.row - (room.depth - 1) / 2) * TILE_SIZE;
          const angle = dirToRotationY(room.facing);
          return [room.id, dx * Math.cos(angle) - dz * Math.sin(angle)] as const;
        }),
      ),
    [rooms],
  );

  // Compute 4-bit cardinal neighbor mask (N/E/S/W) for corridor & lobby auto-tiling
  const neighborMasks = useMemo(() => {
    const walkableSet = new Set<string>();
    for (const r of rooms) {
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
    for (const shaft of lifts) {
      for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) {
        const door = getLiftDoorCell(shaft, f);
        liftDoorLinks.add(`${f}:${door.col}:${door.row}->${shaft.col}:${shaft.row}`);
      }
    }
    for (const r of rooms) {
      if (r.type !== "stairs") continue;
      const lowerDoor = getRoomDoor(r, rooms);
      if (lowerDoor) {
        liftDoorLinks.add(
          `${r.floor}:${lowerDoor.col}:${lowerDoor.row}->${r.col}:${r.row}`,
        );
      }
      const upperLanding = getStairUpperLanding(r, rooms);
      if (upperLanding) {
        liftDoorLinks.add(
          `${r.floor + 1}:${upperLanding.cell.col}:${upperLanding.cell.row}->${r.col}:${r.row}`,
        );
      }
    }

    const masks = new Map<string, number>();
    for (const r of rooms) {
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
  }, [rooms, lifts]);

  // Compute 4-bit corridor/lobby surrounding wall mask: draw walls on any edge bordering empty space!
  // Stay open when bordering another walkable tile, ANY built room, a lift shaft, an upper stairwell opening,
  // or the Ground Floor South street entrance.
  const wallMasks = useMemo(() => {
    const occupiedSet = new Set<string>();
    for (const r of rooms) {
      for (let dc = 0; dc < r.width; dc++) {
        for (let dr = 0; dr < r.depth; dr++) {
          occupiedSet.add(`${r.floor}:${r.col + dc}:${r.row + dr}`);
        }
      }
      if (r.type === "stairs") {
        // Keep the open stairwell landing on floor + 1 open toward adjacent corridors!
        occupiedSet.add(`${r.floor + 1}:${r.col}:${r.row}`);
      }
    }
    for (const shaft of lifts) {
      for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) {
        occupiedSet.add(`${f}:${shaft.col}:${shaft.row}`);
      }
    }

    const masks = new Map<string, number>();
    for (const r of rooms) {
      if (r.type !== "corridor" && r.type !== "lobby") continue;
      const f = r.floor;
      const c = r.col;
      const row = r.row;
      let mask = 0;
      if (!occupiedSet.has(`${f}:${c}:${row - 1}`)) mask |= MASK_N;
      if (!occupiedSet.has(`${f}:${c + 1}:${row}`)) mask |= MASK_E;
      // Leave Ground Floor South entrance (row === GRID_ROWS - 1) open to the street plaza!
      const isGroundSouthEntrance = f === 0 && row === GRID_ROWS - 1;
      if (!isGroundSouthEntrance && !occupiedSet.has(`${f}:${c}:${row + 1}`)) mask |= MASK_S;
      if (!occupiedSet.has(`${f}:${c - 1}:${row}`)) mask |= MASK_W;
      masks.set(r.id, mask);
    }
    return masks;
  }, [rooms, lifts]);

  const builtFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of rooms) set.add(r.floor);
    for (const l of lifts) {
      for (let f = l.minFloor; f <= l.maxFloor; f++) set.add(f);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [rooms, lifts]);

  const visibleRooms = useMemo(() => {
    if (!cutawayEnabled) return rooms;
    // Always show all Stairs / Escalators across floors (just like lift wells!)
    return rooms.filter((r) => r.type === "stairs" || r.floor <= activeFloor);
  }, [rooms, cutawayEnabled, activeFloor]);

  const maxBuiltFloor = useMemo(() => {
    let m = 0;
    for (const r of rooms) {
      if (r.floor > m) m = r.floor;
    }
    return m;
  }, [rooms]);

  // Compute upper stairwell openings (on stair.floor + 1) visible in current view
  const stairUpperOpenings = useMemo(() => {
    return rooms
      .filter(
        (r) =>
          r.type === "stairs" && (!cutawayEnabled || r.floor + 1 <= activeFloor),
      )
      .map((stair) => ({
        stair,
        openDir: getStairUpperLanding(stair, rooms)?.dir ?? null,
      }));
  }, [rooms, cutawayEnabled, activeFloor]);

  // Subtle base concrete slab for built floors under cutaway so empty 10x10 tiles look grounded
  const visibleBuiltFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of visibleRooms) {
      if (!cutawayEnabled || r.floor <= activeFloor) set.add(r.floor);
    }
    set.add(activeFloor);
    return Array.from(set).sort((a, b) => a - b);
  }, [visibleRooms, cutawayEnabled, activeFloor]);

  return (
    <group>
      {/* Structural floor plates (punches real 1x1 openings for lift wells AND stairs rising from below!) */}
      {visibleBuiltFloors.map((f) => (
        <FloorSlab
          key={`slab-${f}`}
          floor={f}
          activeFloor={activeFloor}
          lifts={lifts}
          rooms={rooms}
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

      {visibleRooms.map((room) => (
        <RoomMesh
          key={room.id}
          room={room}
          isSelected={selected?.kind === "room" && selected.id === room.id}
          isActiveSlice={cutawayEnabled && room.floor === activeFloor}
          cutawayEnabled={cutawayEnabled}
          overlayColor={
            overlayMode === "satisfaction"
              ? getEvaluationColor(room)
              : getOverlayColor(overlayMode as OverlayMode, room, floorStats)
          }
          overlayStrong={overlayMode === "satisfaction"}
          nightGlow={nightGlow}
          doorOffset={doorOffsets.get(room.id) ?? 0}
          neighborMask={neighborMasks.get(room.id) ?? 0}
          wallMask={wallMasks.get(room.id) ?? 0}
          onSelect={handleSelectRoom}
          onDemolish={handleDemolishRoom}
        />
      ))}

      <TowerStructureSlabs
        maxBuiltFloor={maxBuiltFloor}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
        nightGlow={nightGlow}
      />
      <FloorNumberMarkers
        builtFloors={builtFloors}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
      />
    </group>
  );
}
