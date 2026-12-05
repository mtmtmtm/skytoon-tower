"use client";

import React, { useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_COLS,
  ROOM_DEFS,
  TILE_WIDTH,
  TOWER_DEPTH,
  colToWorldX,
  floorToWorldY,
  formatFloorLabel,
} from "@/game/constants";
import type {
  BuildTool,
  FloorTrafficStats,
  OverlayMode,
  RoomInstance,
} from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  COMMERCIAL_VARIANTS,
  MALL_VARIANTS,
  RESIDENTIAL_VARIANTS,
  getBadgeTexture,
  getOverlayColor,
  getSkyPalette,
  getToonGradientMap,
} from "./CartoonMaterials";

const HALF_D = TOWER_DEPTH / 2;
const SLAB_H = 0.14;
const CEIL_H = 0.12;
const WALL_T = 0.14;
const SIDE_T = 0.11;

function SelectionPulseFrame({
  width,
  height,
  depth,
}: {
  width: number;
  height: number;
  depth: number;
}) {
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);

  useFrame(({ clock }) => {
    const pulse = 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 5.2);
    if (matRef.current) {
      matRef.current.opacity = 0.65 + pulse * 0.35;
    }
    if (groupRef.current) {
      const s = 1.006 + pulse * 0.012;
      groupRef.current.scale.set(s, s, 1);
    }
  });

  const bar = 0.09;
  const hw = width / 2;
  const hh = height / 2;
  const frontZ = depth / 2 + 0.06;

  return (
    <group ref={groupRef} position={[0, hh, 0]}>
      {/* Bright front selection border frame */}
      <mesh position={[0, hh, frontZ]}>
        <boxGeometry args={[width + bar, bar, bar]} />
        <meshBasicMaterial ref={matRef} color="#fde047" transparent opacity={0.95} />
      </mesh>
      <mesh position={[0, -hh, frontZ]}>
        <boxGeometry args={[width + bar, bar, bar]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
      </mesh>
      <mesh position={[-hw, 0, frontZ]}>
        <boxGeometry args={[bar, height + bar, bar]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
      </mesh>
      <mesh position={[hw, 0, frontZ]}>
        <boxGeometry args={[bar, height + bar, bar]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
      </mesh>
    </group>
  );
}

function LobbyFurniture({
  room,
  w,
  toonMap,
  nightGlow,
}: {
  room: RoomInstance;
  w: number;
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  const lampIntensity = 0.5 + nightGlow * 1.4;
  return (
    <group>
      {/* Warm cream & subtle gold accent marble floor inlay */}
      <mesh position={[0, SLAB_H + 0.01, 0.2]} receiveShadow>
        <boxGeometry args={[w - 0.5, 0.02, TOWER_DEPTH - 1.1]} />
        <meshToonMaterial color="#fef3c7" gradientMap={toonMap} />
      </mesh>
      {/* Golden reception desk */}
      <group position={[0, SLAB_H, -0.75]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.84, 0.62]} />
          <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 0.88, 0]} castShadow>
          <boxGeometry args={[1.78, 0.1, 0.72]} />
          <meshToonMaterial color="#fffbeb" gradientMap={toonMap} />
        </mesh>
        {/* Reception monitor & tiny gold service bell */}
        <mesh position={[-0.35, 1.1, -0.05]} castShadow>
          <boxGeometry args={[0.36, 0.26, 0.06]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={0.4 + nightGlow * 0.9}
          />
        </mesh>
        <mesh position={[0.42, 0.98, 0.12]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshToonMaterial color="#fde047" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* Two potted lobby palms */}
      {[-w / 2 + 0.55, w / 2 - 0.55].map((px, idx) => (
        <group key={`lplant-${idx}`} position={[px, SLAB_H, -1.15]}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.15, 0.44, 8]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.68, 0]} castShadow>
            <icosahedronGeometry args={[0.36, 1]} />
            <meshToonMaterial color="#22c55e" gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* Hanging warm globe pendant lights */}
      {[-0.9, 0.9].map((lx, idx) => (
        <group key={`lpendant-${idx}`} position={[lx, FLOOR_HEIGHT - CEIL_H, 0.1]}>
          <mesh position={[0, -0.18, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.36, 6]} />
            <meshToonMaterial color="#78350f" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, -0.4, 0]}>
            <sphereGeometry args={[0.16, 10, 10]} />
            <meshStandardMaterial
              color="#fffbeb"
              emissive="#fde047"
              emissiveIntensity={lampIntensity}
            />
          </mesh>
        </group>
      ))}

      {/* Grand revolving glass entrance arch on Ground Floor (floor 0) */}
      {room.floor === 0 && (
        <group position={[0, SLAB_H, HALF_D - 0.24]}>
          <mesh position={[-0.78, 0.86, 0]} castShadow>
            <boxGeometry args={[0.14, 1.72, 0.16]} />
            <meshToonMaterial color="#d97706" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0.78, 0.86, 0]} castShadow>
            <boxGeometry args={[0.14, 1.72, 0.16]} />
            <meshToonMaterial color="#d97706" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 1.72, 0]} castShadow>
            <boxGeometry args={[1.7, 0.16, 0.22]} />
            <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.84, 0]}>
            <boxGeometry args={[1.42, 1.6, 0.06]} />
            <meshStandardMaterial
              color="#bae6fd"
              transparent
              opacity={0.28}
              roughness={0.15}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

function CarParkFurniture({
  w,
  toonMap,
  nightGlow,
}: {
  w: number;
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  const bayLines = [-1.0, 0, 1.0];
  const wheelStopXs = [-1.45, -0.48, 0.48, 1.45];
  const pSignTex = useMemo(() => getBadgeTexture("P", "#16a34a", "#ffffff", "#bbf7d0"), []);

  return (
    <group>
      {/* Painted parking bay lines */}
      {bayLines.map((bx, i) => (
        <mesh key={`bay-${i}`} position={[bx, SLAB_H + 0.012, -0.15]}>
          <boxGeometry args={[0.07, 0.02, 2.75]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
      ))}
      {/* Yellow parking wheel stops */}
      {wheelStopXs.map((wx, i) => (
        <mesh key={`stop-${i}`} position={[wx, SLAB_H + 0.06, -1.55]} castShadow>
          <boxGeometry args={[0.56, 0.1, 0.14]} />
          <meshToonMaterial color="#facc15" gradientMap={toonMap} />
        </mesh>
      ))}

      {/* Safety-striped yellow/black support pillars near front corners */}
      {[-w / 2 + 0.22, w / 2 - 0.22].map((px, i) => (
        <group key={`cpillar-${i}`} position={[px, SLAB_H, HALF_D - 0.35]}>
          <mesh position={[0, 1.05, 0]} castShadow>
            <boxGeometry args={[0.24, FLOOR_HEIGHT - SLAB_H - CEIL_H, 0.24]} />
            <meshToonMaterial color="#64748b" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[0.27, 0.24, 0.27]} />
            <meshToonMaterial color="#facc15" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.62, 0]}>
            <boxGeometry args={[0.27, 0.18, 0.27]} />
            <meshToonMaterial color="#1e293b" gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* Twin hanging fluorescent tubes */}
      {[-0.85, 0.85].map((lx, i) => (
        <mesh key={`fluor-${i}`} position={[lx, FLOOR_HEIGHT - CEIL_H - 0.1, 0.2]}>
          <boxGeometry args={[1.1, 0.07, 0.14]} />
          <meshStandardMaterial
            color="#e0f2fe"
            emissive="#bae6fd"
            emissiveIntensity={0.85 + nightGlow * 0.85}
          />
        </mesh>
      ))}

      {/* Hanging "P" sign */}
      <mesh position={[0, FLOOR_HEIGHT - CEIL_H - 0.32, HALF_D - 0.55]}>
        <boxGeometry args={[0.72, 0.36, 0.08]} />
        <meshToonMaterial color="#15803d" gradientMap={toonMap} />
      </mesh>
      {pSignTex && (
        <mesh position={[0, FLOOR_HEIGHT - CEIL_H - 0.32, HALF_D - 0.5]}>
          <planeGeometry args={[0.66, 0.32]} />
          <meshBasicMaterial map={pSignTex} transparent />
        </mesh>
      )}

      {/* Basement utility pipes along the back wall */}
      <mesh
        position={[0, FLOOR_HEIGHT - 0.45, -HALF_D + 0.24]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <cylinderGeometry args={[0.07, 0.07, w - 0.4, 8]} />
        <meshToonMaterial color="#38bdf8" gradientMap={toonMap} />
      </mesh>
      <mesh
        position={[0, FLOOR_HEIGHT - 0.65, -HALF_D + 0.24]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <cylinderGeometry args={[0.055, 0.055, w - 0.4, 8]} />
        <meshToonMaterial color="#fb923c" gradientMap={toonMap} />
      </mesh>
    </group>
  );
}

function MallFurniture({
  room,
  w,
  toonMap,
  nightGlow,
}: {
  room: RoomInstance;
  w: number;
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  const v = MALL_VARIANTS[room.variant % MALL_VARIANTS.length];
  const stripeCount = 6;
  const stripeW = (w - 0.16) / stripeCount;

  return (
    <group>
      {/* Cheerful striped cartoon boutique awning along front top edge */}
      <group position={[0, FLOOR_HEIGHT - 0.2, HALF_D + 0.24]} rotation={[0.38, 0, 0]}>
        {Array.from({ length: stripeCount }).map((_, idx) => {
          const sx = -w / 2 + 0.08 + stripeW * (idx + 0.5);
          return (
            <mesh key={`awn-${idx}`} position={[sx, 0, 0]} castShadow>
              <boxGeometry args={[stripeW, 0.1, 0.65]} />
              <meshToonMaterial
                color={idx % 2 === 0 ? v.awningA : v.awningB}
                gradientMap={toonMap}
              />
            </mesh>
          );
        })}
      </group>

      {/* Glowing boutique signboard on back wall */}
      <mesh position={[0, FLOOR_HEIGHT - 0.56, -HALF_D + 0.22]}>
        <boxGeometry args={[1.9, 0.34, 0.08]} />
        <meshStandardMaterial
          color={v.accent}
          emissive={v.accent}
          emissiveIntensity={0.55 + nightGlow * 1.1}
        />
      </mesh>

      {/* Colorful merchandise display racks */}
      {[-1.15, 0.15].map((rx, idx) => (
        <group key={`rack-${idx}`} position={[rx, SLAB_H, -1.25]}>
          <mesh position={[0, 0.52, 0]} castShadow>
            <boxGeometry args={[0.92, 1.04, 0.46]} />
            <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
          </mesh>
          {/* Colorful folded merchandise blocks */}
          <mesh position={[-0.22, 0.72, 0.05]} castShadow>
            <boxGeometry args={[0.3, 0.22, 0.32]} />
            <meshToonMaterial color={v.accent} gradientMap={toonMap} />
          </mesh>
          <mesh position={[0.22, 0.72, 0.05]} castShadow>
            <boxGeometry args={[0.3, 0.22, 0.32]} />
            <meshToonMaterial color="#fde047" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.34, 0.05]} castShadow>
            <boxGeometry args={[0.68, 0.22, 0.32]} />
            <meshToonMaterial color={v.rack} gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* Checkout cashier counter on right */}
      <group position={[1.25, SLAB_H, -0.35]}>
        <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.85, 0.8, 0.65]} />
          <meshToonMaterial color={v.awningA} gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 0.83, 0]}>
          <boxGeometry args={[0.92, 0.07, 0.72]} />
          <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
        </mesh>
        {/* Tiny cash register */}
        <mesh position={[0, 0.98, 0]} castShadow>
          <boxGeometry args={[0.28, 0.22, 0.24]} />
          <meshToonMaterial color="#334155" gradientMap={toonMap} />
        </mesh>
      </group>
    </group>
  );
}

function FoodCourtFurniture({
  toonMap,
  nightGlow,
}: {
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  return (
    <group>
      {/* Checkered back cafe service counter */}
      <group position={[0, SLAB_H, -1.35]}>
        <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.1, 0.8, 0.65]} />
          <meshToonMaterial color="#f97316" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 0.84, 0]}>
          <boxGeometry args={[3.2, 0.08, 0.74]} />
          <meshToonMaterial color="#fff7ed" gradientMap={toonMap} />
        </mesh>
        {/* Glass pastry display case */}
        <mesh position={[-0.75, 1.06, 0.05]} castShadow>
          <boxGeometry args={[0.95, 0.36, 0.46]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} />
        </mesh>
        <mesh position={[-0.95, 0.98, 0.05]}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshToonMaterial color="#fb7185" gradientMap={toonMap} />
        </mesh>
        <mesh position={[-0.6, 0.98, 0.05]}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshToonMaterial color="#facc15" gradientMap={toonMap} />
        </mesh>
        {/* Espresso machine */}
        <mesh position={[0.9, 1.06, -0.05]} castShadow>
          <boxGeometry args={[0.45, 0.36, 0.36]} />
          <meshToonMaterial color="#dc2626" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* Chalkboard menu board on back wall */}
      <mesh position={[0, FLOOR_HEIGHT - 0.66, -HALF_D + 0.2]}>
        <boxGeometry args={[2.1, 0.56, 0.07]} />
        <meshToonMaterial color="#1e293b" gradientMap={toonMap} />
      </mesh>
      <mesh position={[-0.45, FLOOR_HEIGHT - 0.62, -HALF_D + 0.25]}>
        <boxGeometry args={[0.72, 0.08, 0.02]} />
        <meshToonMaterial color="#fde047" gradientMap={toonMap} />
      </mesh>
      <mesh position={[0.45, FLOOR_HEIGHT - 0.72, -HALF_D + 0.25]}>
        <boxGeometry args={[0.68, 0.08, 0.02]} />
        <meshToonMaterial color="#fb923c" gradientMap={toonMap} />
      </mesh>

      {/* Cute round bistro tables with colorful stools */}
      {[-1.0, 1.0].map((tx, idx) => (
        <group key={`table-${idx}`} position={[tx, SLAB_H, 0.55]}>
          <mesh position={[0, 0.28, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.14, 0.56, 8]} />
            <meshToonMaterial color="#475569" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.58, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.42, 0.07, 12]} />
            <meshToonMaterial color="#fef3c7" gradientMap={toonMap} />
          </mesh>
          {[-0.55, 0.55].map((sx, sIdx) => (
            <mesh key={`stool-${sIdx}`} position={[sx, 0.22, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.14, 0.44, 10]} />
              <meshToonMaterial
                color={(idx + sIdx) % 2 === 0 ? "#fb7185" : "#38bdf8"}
                gradientMap={toonMap}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Warm hanging cafe bulbs */}
      {[-1.0, 0, 1.0].map((lx, i) => (
        <mesh key={`fcbulb-${i}`} position={[lx, FLOOR_HEIGHT - CEIL_H - 0.24, 0.2]}>
          <sphereGeometry args={[0.11, 8, 8]} />
          <meshStandardMaterial
            color="#fff7ed"
            emissive="#fb923c"
            emissiveIntensity={0.55 + nightGlow * 1.4}
          />
        </mesh>
      ))}
    </group>
  );
}

function CommercialFurniture({
  room,
  w,
  toonMap,
  nightGlow,
}: {
  room: RoomInstance;
  w: number;
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  const v = COMMERCIAL_VARIANTS[room.variant % COMMERCIAL_VARIANTS.length];
  const deskXs = [-1.8, -0.35, 1.1];
  const monitorIntensity = 0.55 + nightGlow * 1.65;

  return (
    <group>
      {/* Modern office desks with glowing cyan computer monitors & chairs */}
      {deskXs.map((dx, idx) => (
        <group key={`desk-${idx}`} position={[dx, SLAB_H, -0.65]}>
          {/* Desk top */}
          <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.1, 0.08, 0.64]} />
            <meshToonMaterial color={v.desk} gradientMap={toonMap} />
          </mesh>
          {/* Desk legs */}
          <mesh position={[-0.48, 0.28, 0]}>
            <boxGeometry args={[0.08, 0.56, 0.56]} />
            <meshToonMaterial color="#94a3b8" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0.48, 0.28, 0]}>
            <boxGeometry args={[0.08, 0.56, 0.56]} />
            <meshToonMaterial color="#94a3b8" gradientMap={toonMap} />
          </mesh>
          {/* Glowing monitor */}
          <mesh position={[0, 0.84, -0.14]} castShadow>
            <boxGeometry args={[0.46, 0.32, 0.06]} />
            <meshStandardMaterial
              color="#7dd3fc"
              emissive="#38bdf8"
              emissiveIntensity={monitorIntensity}
            />
          </mesh>
          {/* Office chair */}
          <mesh position={[0, 0.24, 0.52]} castShadow>
            <boxGeometry args={[0.38, 0.1, 0.38]} />
            <meshToonMaterial color={v.chair} gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.5, 0.68]} castShadow>
            <boxGeometry args={[0.38, 0.44, 0.08]} />
            <meshToonMaterial color={v.chair} gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* Tall filing cabinet on right */}
      <mesh position={[w / 2 - 0.55, SLAB_H + 0.58, -1.25]} castShadow>
        <boxGeometry args={[0.56, 1.16, 0.55]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={toonMap} />
      </mesh>
      {/* Potted office plant */}
      <group position={[w / 2 - 0.55, SLAB_H, 0.85]}>
        <mesh position={[0, 0.18, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.12, 0.36, 8]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 0.52, 0]} castShadow>
          <icosahedronGeometry args={[0.28, 1]} />
          <meshToonMaterial color="#22c55e" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* Glass divider panel */}
      <mesh position={[0.38, SLAB_H + 0.72, 0.2]}>
        <boxGeometry args={[0.06, 1.44, 1.4]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} />
      </mesh>

      {/* Whiteboard with colorful bar chart on back wall */}
      <mesh position={[-0.7, FLOOR_HEIGHT - 0.78, -HALF_D + 0.2]}>
        <boxGeometry args={[1.65, 0.72, 0.06]} />
        <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
      </mesh>
      <mesh position={[-1.1, FLOOR_HEIGHT - 0.86, -HALF_D + 0.24]}>
        <boxGeometry args={[0.16, 0.24, 0.02]} />
        <meshToonMaterial color="#38bdf8" gradientMap={toonMap} />
      </mesh>
      <mesh position={[-0.85, FLOOR_HEIGHT - 0.78, -HALF_D + 0.24]}>
        <boxGeometry args={[0.16, 0.4, 0.02]} />
        <meshToonMaterial color="#22c55e" gradientMap={toonMap} />
      </mesh>
      <mesh position={[-0.6, FLOOR_HEIGHT - 0.72, -HALF_D + 0.24]}>
        <boxGeometry args={[0.16, 0.52, 0.02]} />
        <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
      </mesh>
    </group>
  );
}

function ResidentialFurniture({
  room,
  w,
  toonMap,
  nightGlow,
}: {
  room: RoomInstance;
  w: number;
  toonMap: THREE.DataTexture;
  nightGlow: number;
}) {
  const v = RESIDENTIAL_VARIANTS[room.variant % RESIDENTIAL_VARIANTS.length];
  const isBedroomLayout = room.variant % 2 === 0;
  const lampGlow = 0.45 + nightGlow * 1.9;

  return (
    <group>
      {/* Cozy area rug */}
      <mesh position={[-0.4, SLAB_H + 0.015, 0.1]}>
        <boxGeometry args={[2.5, 0.03, 1.85]} />
        <meshToonMaterial color={v.rug} gradientMap={toonMap} />
      </mesh>

      {isBedroomLayout ? (
        /* Cute miniature bed with bright duvet & pillow */
        <group position={[-1.4, SLAB_H, -0.7]}>
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.5, 0.44, 1.85]} />
            <meshToonMaterial color={CARTOON_PALETTE.woodWarm} gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.44, 0.14]} castShadow>
            <boxGeometry args={[1.42, 0.16, 1.48]} />
            <meshToonMaterial color={v.fabric} gradientMap={toonMap} />
          </mesh>
          {/* Headboard & pillows */}
          <mesh position={[0, 0.68, -0.88]} castShadow>
            <boxGeometry args={[1.5, 0.54, 0.1]} />
            <meshToonMaterial color={CARTOON_PALETTE.woodDark} gradientMap={toonMap} />
          </mesh>
          <mesh position={[-0.32, 0.52, -0.62]} castShadow>
            <boxGeometry args={[0.5, 0.14, 0.34]} />
            <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0.32, 0.52, -0.62]} castShadow>
            <boxGeometry args={[0.5, 0.14, 0.34]} />
            <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
          </mesh>
        </group>
      ) : (
        /* Cozy L-shaped living room sofa + coffee table */
        <group position={[-1.2, SLAB_H, -0.75]}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <boxGeometry args={[2.1, 0.48, 0.74]} />
            <meshToonMaterial color={v.fabric} gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.54, -0.28]} castShadow>
            <boxGeometry args={[2.1, 0.44, 0.2]} />
            <meshToonMaterial color={v.fabric} gradientMap={toonMap} />
          </mesh>
          <mesh position={[-0.72, 0.24, 0.65]} castShadow>
            <boxGeometry args={[0.66, 0.48, 0.72]} />
            <meshToonMaterial color={v.fabric} gradientMap={toonMap} />
          </mesh>
          {/* Coffee table */}
          <mesh position={[0.28, 0.22, 0.92]} castShadow>
            <boxGeometry args={[0.92, 0.12, 0.52]} />
            <meshToonMaterial color={CARTOON_PALETTE.woodWarm} gradientMap={toonMap} />
          </mesh>
        </group>
      )}

      {/* Cozy kitchen/console cabinet on right */}
      <mesh position={[1.75, SLAB_H + 0.42, -1.25]} castShadow>
        <boxGeometry args={[1.35, 0.84, 0.62]} />
        <meshToonMaterial color="#fffbeb" gradientMap={toonMap} />
      </mesh>
      <mesh position={[1.75, SLAB_H + 0.87, -1.25]}>
        <boxGeometry args={[1.4, 0.08, 0.66]} />
        <meshToonMaterial color={CARTOON_PALETTE.woodWarm} gradientMap={toonMap} />
      </mesh>

      {/* Warm amber standing floor lamp (glows cozy at night!) */}
      <group position={[0.62, SLAB_H, -1.2]}>
        <mesh position={[0, 0.62, 0]}>
          <cylinderGeometry args={[0.035, 0.05, 1.24, 8]} />
          <meshToonMaterial color="#78350f" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 1.32, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.26, 0.34, 10]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={lampGlow}
          />
        </mesh>
      </group>

      {/* Framed colorful wall art on back wall */}
      <mesh position={[0.15, FLOOR_HEIGHT - 0.78, -HALF_D + 0.2]}>
        <boxGeometry args={[0.92, 0.66, 0.06]} />
        <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
      </mesh>
      <mesh position={[0.15, FLOOR_HEIGHT - 0.78, -HALF_D + 0.24]}>
        <boxGeometry args={[0.74, 0.48, 0.02]} />
        <meshToonMaterial color={v.accent} gradientMap={toonMap} />
      </mesh>

      {/* Cute potted plant */}
      <group position={[2.2, SLAB_H, 0.85]}>
        <mesh position={[0, 0.16, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.12, 0.32, 8]} />
          <meshToonMaterial color="#fb923c" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 0.48, 0]} castShadow>
          <icosahedronGeometry args={[0.26, 1]} />
          <meshToonMaterial color="#22c55e" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* Charming front mini-balcony railing along lower front cutaway edge */}
      <group position={[0, SLAB_H, HALF_D - 0.1]}>
        <mesh position={[0, 0.46, 0]}>
          <boxGeometry args={[w - 0.3, 0.06, 0.06]} />
          <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
        </mesh>
        {[-2.2, -1.3, -0.4, 0.4, 1.3, 2.2].map((bx, i) => (
          <mesh key={`bal-${i}`} position={[bx, 0.23, 0]}>
            <boxGeometry args={[0.05, 0.46, 0.05]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function StairsFurniture({
  w,
  toonMap,
}: {
  w: number;
  toonMap: THREE.DataTexture;
}) {
  const pulseRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame(({ clock }) => {
    if (pulseRef.current) {
      pulseRef.current.emissiveIntensity = 0.65 + 0.45 * Math.sin(clock.getElapsedTime() * 4.0);
    }
  });

  const steps = 10;
  const runW = w - 0.36;
  const riseH = FLOOR_HEIGHT - 0.08;
  const diagLen = Math.hypot(runW, riseH);
  const diagAngle = Math.atan2(riseH, runW);

  return (
    <group>
      {/* Crisp diagonal escalator / staircase steps */}
      {Array.from({ length: steps }).map((_, i) => {
        const frac = (i + 0.5) / steps;
        const sx = -runW / 2 + frac * runW;
        const sy = SLAB_H + frac * riseH;
        return (
          <mesh key={`step-${i}`} position={[sx, sy, 0]} castShadow receiveShadow>
            <boxGeometry args={[runW / steps + 0.06, 0.14, 1.55]} />
            <meshToonMaterial
              color={i % 2 === 0 ? "#e2e8f0" : "#cbd5e1"}
              gradientMap={toonMap}
            />
          </mesh>
        );
      })}

      {/* Sleek diagonal side handrails */}
      {[-0.82, 0.82].map((rz, idx) => (
        <group
          key={`rail-${idx}`}
          position={[0, SLAB_H + riseH / 2 + 0.42, rz]}
          rotation={[0, 0, diagAngle]}
        >
          <mesh castShadow>
            <boxGeometry args={[diagLen, 0.09, 0.08]} />
            <meshToonMaterial color="#6366f1" gradientMap={toonMap} />
          </mesh>
          {/* Translucent side balustrade */}
          <mesh position={[0, -0.24, 0]}>
            <boxGeometry args={[diagLen, 0.4, 0.04]} />
            <meshStandardMaterial color="#c7d2fe" transparent opacity={0.45} />
          </mesh>
        </group>
      ))}

      {/* Subtle moving-step glowing guide strip */}
      <mesh
        position={[0, SLAB_H + riseH / 2 + 0.09, 0.82]}
        rotation={[0, 0, diagAngle]}
      >
        <boxGeometry args={[diagLen * 0.85, 0.05, 0.05]} />
        <meshStandardMaterial
          ref={pulseRef}
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={0.85}
        />
      </mesh>
    </group>
  );
}

interface SingleRoomProps {
  room: RoomInstance;
  isSelected: boolean;
  activeTool: BuildTool;
  overlayColor: string | null;
  nightGlow: number;
  toonMap: THREE.DataTexture;
  onSelect: (room: RoomInstance) => void;
  onDemolish: (floor: number, col: number) => void;
}

const SingleRoom = React.memo(function SingleRoom({
  room,
  isSelected,
  activeTool,
  overlayColor,
  nightGlow,
  toonMap,
  onSelect,
  onDemolish,
}: SingleRoomProps) {
  const w = room.width * TILE_WIDTH;
  const centerX = colToWorldX(room.col) + ((room.width - 1) * TILE_WIDTH) / 2;
  const floorY = floorToWorldY(room.floor);
  const def = ROOM_DEFS[room.type];

  // Pick cheerful interior wall & floor palette per room type/variant
  const { wallColor, floorColor, trimColor } = useMemo(() => {
    switch (room.type) {
      case "lobby":
        return { wallColor: "#fef3c7", floorColor: "#f5e6c8", trimColor: "#f59e0b" };
      case "carpark":
        return { wallColor: "#64748b", floorColor: "#475569", trimColor: "#38bdf8" };
      case "mall": {
        const mv = MALL_VARIANTS[room.variant % MALL_VARIANTS.length];
        return { wallColor: mv.wall, floorColor: "#fff1f2", trimColor: mv.accent };
      }
      case "foodcourt":
        return { wallColor: "#ffedd5", floorColor: "#fed7aa", trimColor: "#f97316" };
      case "commercial": {
        const cv = COMMERCIAL_VARIANTS[room.variant % COMMERCIAL_VARIANTS.length];
        return { wallColor: cv.wall, floorColor: "#e2e8f0", trimColor: cv.trim };
      }
      case "residential": {
        const rv = RESIDENTIAL_VARIANTS[room.variant % RESIDENTIAL_VARIANTS.length];
        return { wallColor: rv.wall, floorColor: "#e7d5be", trimColor: rv.accent };
      }
      case "stairs":
        return { wallColor: "#e2e8f0", floorColor: "#cbd5e1", trimColor: "#6366f1" };
      default:
        return { wallColor: def.color, floorColor: "#e2e8f0", trimColor: def.accentColor };
    }
  }, [room.type, room.variant, def.color, def.accentColor]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // Ignore orbit drag releases
    if (activeTool === "select") {
      e.stopPropagation();
      onSelect(room);
    } else if (activeTool === "demolish") {
      e.stopPropagation();
      onDemolish(room.floor, room.col);
    }
  };

  return (
    <group position={[centerX, floorY, 0]} onClick={handleClick}>
      {/* === DOLLHOUSE CUTAWAY SHELL (OPEN +Z FRONT) === */}
      {/* Floor slab */}
      <mesh position={[0, SLAB_H / 2, 0]} receiveShadow castShadow>
        <boxGeometry args={[w, SLAB_H, TOWER_DEPTH]} />
        <meshToonMaterial color={floorColor} gradientMap={toonMap} />
      </mesh>

      {/* Ceiling slab (open cutout for stairs so vertical climb reads clearly) */}
      {room.type === "stairs" ? (
        <mesh position={[0, FLOOR_HEIGHT - CEIL_H / 2, -HALF_D + 0.55]} receiveShadow>
          <boxGeometry args={[w, CEIL_H, 1.1]} />
          <meshToonMaterial color="#f1f5f9" gradientMap={toonMap} />
        </mesh>
      ) : (
        <mesh position={[0, FLOOR_HEIGHT - CEIL_H / 2, 0]} receiveShadow castShadow>
          <boxGeometry args={[w, CEIL_H, TOWER_DEPTH]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
      )}

      {/* Back wall (-Z) */}
      <mesh position={[0, FLOOR_HEIGHT / 2, -HALF_D + WALL_T / 2]} receiveShadow castShadow>
        <boxGeometry args={[w, FLOOR_HEIGHT, WALL_T]} />
        <meshToonMaterial color={wallColor} gradientMap={toonMap} />
      </mesh>

      {/* Left & Right cutaway partition walls */}
      <mesh
        position={[-w / 2 + SIDE_T / 2, FLOOR_HEIGHT / 2, -0.04]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[SIDE_T, FLOOR_HEIGHT, TOWER_DEPTH - 0.08]} />
        <meshToonMaterial color="#f1f5f9" gradientMap={toonMap} />
      </mesh>
      <mesh
        position={[w / 2 - SIDE_T / 2, FLOOR_HEIGHT / 2, -0.04]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[SIDE_T, FLOOR_HEIGHT, TOWER_DEPTH - 0.08]} />
        <meshToonMaterial color="#f1f5f9" gradientMap={toonMap} />
      </mesh>

      {/* Crisp cartoon front trim accent strip on ceiling fascia */}
      <mesh position={[0, FLOOR_HEIGHT - 0.06, HALF_D + 0.01]}>
        <boxGeometry args={[w - 0.04, 0.13, 0.06]} />
        <meshToonMaterial color={overlayColor ?? trimColor} gradientMap={toonMap} />
      </mesh>
      {/* Subtle cream floor front edge trim */}
      <mesh position={[0, 0.06, HALF_D + 0.01]}>
        <boxGeometry args={[w - 0.04, 0.12, 0.05]} />
        <meshToonMaterial color={CARTOON_PALETTE.trimCream} gradientMap={toonMap} />
      </mesh>

      {/* === ROOM-SPECIFIC MINIATURE PROCEDURAL FURNITURE === */}
      {room.type === "lobby" && (
        <LobbyFurniture room={room} w={w} toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "carpark" && (
        <CarParkFurniture w={w} toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "mall" && (
        <MallFurniture room={room} w={w} toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "foodcourt" && (
        <FoodCourtFurniture toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "commercial" && (
        <CommercialFurniture room={room} w={w} toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "residential" && (
        <ResidentialFurniture room={room} w={w} toonMap={toonMap} nightGlow={nightGlow} />
      )}
      {room.type === "stairs" && <StairsFurniture w={w} toonMap={toonMap} />}

      {/* === OVERLAY TINT WASH (traffic / satisfaction / zones) === */}
      {overlayColor && (
        <group>
          <mesh position={[0, SLAB_H + 0.03, 0]}>
            <boxGeometry args={[w - 0.18, 0.04, TOWER_DEPTH - 0.22]} />
            <meshBasicMaterial color={overlayColor} transparent opacity={0.48} />
          </mesh>
          <mesh position={[0, FLOOR_HEIGHT / 2, HALF_D + 0.025]}>
            <planeGeometry args={[w - 0.16, FLOOR_HEIGHT - 0.22]} />
            <meshBasicMaterial color={overlayColor} transparent opacity={0.18} />
          </mesh>
        </group>
      )}

      {/* === PULSING SELECTION OUTLINE === */}
      {isSelected && (
        <SelectionPulseFrame width={w} height={FLOOR_HEIGHT} depth={TOWER_DEPTH} />
      )}
    </group>
  );
});

/**
 * Decorative skyline crown / parapet cap sitting cleanly atop the highest built floor.
 */
function TowerRoofCrown({
  rooms,
  toonMap,
}: {
  rooms: RoomInstance[];
  toonMap: THREE.DataTexture;
}) {
  const beaconRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame(({ clock }) => {
    if (beaconRef.current) {
      const blink = Math.sin(clock.getElapsedTime() * 4.5) > 0 ? 2.4 : 0.3;
      beaconRef.current.emissiveIntensity = blink;
    }
  });

  const roofBounds = useMemo(() => {
    let maxFloor = -999;
    for (const r of rooms) {
      if (r.floor >= 0 && r.floor > maxFloor) maxFloor = r.floor;
    }
    if (maxFloor < 0) return null;

    let minCol = GRID_COLS;
    let maxCol = -1;
    for (const r of rooms) {
      if (r.floor === maxFloor) {
        minCol = Math.min(minCol, r.col);
        maxCol = Math.max(maxCol, r.col + r.width - 1);
      }
    }
    if (maxCol < minCol) return null;

    const spanCols = maxCol - minCol + 1;
    const width = spanCols * TILE_WIDTH + 0.36;
    const centerX =
      colToWorldX(minCol) + ((spanCols - 1) * TILE_WIDTH) / 2;
    const y = floorToWorldY(maxFloor + 1);
    return { width, centerX, y };
  }, [rooms]);

  if (!roofBounds) return null;

  return (
    <group position={[roofBounds.centerX, roofBounds.y, 0]}>
      {/* Decorative parapet roof slab */}
      <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
        <boxGeometry args={[roofBounds.width, 0.32, TOWER_DEPTH + 0.34]} />
        <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
      </mesh>
      {/* Golden skyline accent cornice */}
      <mesh position={[0, 0.36, HALF_D + 0.14]} castShadow>
        <boxGeometry args={[roofBounds.width + 0.14, 0.14, 0.16]} />
        <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
      </mesh>
      {/* Cute rooftop AC boxes */}
      <mesh position={[-roofBounds.width * 0.28, 0.6, -0.6]} castShadow>
        <boxGeometry args={[1.15, 0.56, 0.95]} />
        <meshToonMaterial color="#94a3b8" gradientMap={toonMap} />
      </mesh>
      {/* Cartoon rooftop solar panel */}
      <mesh
        position={[roofBounds.width * 0.25, 0.62, -0.4]}
        rotation={[0.28, 0, 0]}
        castShadow
      >
        <boxGeometry args={[1.6, 0.08, 1.05]} />
        <meshToonMaterial color="#0284c7" gradientMap={toonMap} />
      </mesh>
      {/* Cute blinking skyline spire antenna */}
      <group position={[0, 0.32, -0.8]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.46, 0.9, 8]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 1.65, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.12, 1.8, 8]} />
          <meshToonMaterial color="#ef4444" gradientMap={toonMap} />
        </mesh>
        <mesh position={[0, 2.6, 0]}>
          <sphereGeometry args={[0.14, 10, 10]} />
          <meshStandardMaterial
            ref={beaconRef}
            color="#fca5a5"
            emissive="#ef4444"
            emissiveIntensity={1.6}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Clean 3D floor number badges (B3..B1, G, 1F..20F) positioned along the left edge of the tower.
 */
function FloorMarkers({
  floors,
  toonMap,
}: {
  floors: number[];
  toonMap: THREE.DataTexture;
}) {
  const leftX = -(GRID_COLS * TILE_WIDTH) / 2 - 0.78;

  return (
    <group>
      {floors.map((f) => {
        const label = formatFloorLabel(f);
        const bg =
          f < 0
            ? "#334155"
            : f === 0
              ? "#f59e0b"
              : f % 5 === 0
                ? "#0284c7"
                : "#475569";
        const tex = getBadgeTexture(label, bg, "#ffffff", "#f8fafc");
        return (
          <group key={`flabel-${f}`} position={[leftX, floorToWorldY(f) + FLOOR_HEIGHT * 0.5, HALF_D - 0.1]}>
            <mesh>
              <boxGeometry args={[1.02, 0.52, 0.1]} />
              <meshToonMaterial color={bg} gradientMap={toonMap} />
            </mesh>
            {tex && (
              <mesh position={[0, 0, 0.06]}>
                <planeGeometry args={[0.98, 0.48]} />
                <meshBasicMaterial map={tex} transparent />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

export function RoomModels() {
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const selected = useGameStore((s) => s.selected);
  const activeTool = useGameStore((s) => s.activeTool);
  const overlayMode = useGameStore((s) => s.overlayMode);
  const floorStats = useGameStore((s) => s.metrics.floorStats);
  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);

  // Quantized nightGlow selector avoids 60fps React re-renders of all rooms
  const nightGlow = useGameStore(
    (s) => Math.round(getSkyPalette(s.timeMinutes).nightGlow * 8) / 8,
  );

  const toonMap = useMemo(() => getToonGradientMap(), []);

  // Compute active floor range for crisp left-edge floor badges
  const markerFloors = useMemo(() => {
    let minF = 0;
    let maxF = 0;
    for (const r of rooms) {
      if (r.floor < minF) minF = r.floor;
      if (r.floor > maxF) maxF = r.floor;
    }
    for (const l of lifts) {
      if (l.minFloor < minF) minF = l.minFloor;
      if (l.maxFloor > maxF) maxF = l.maxFloor;
    }
    const arr: number[] = [];
    for (let f = minF; f <= maxF; f++) arr.push(f);
    return arr;
  }, [rooms, lifts]);

  const handleSelect = React.useCallback(
    (room: RoomInstance) => {
      setSelected({ kind: "room", id: room.id });
    },
    [setSelected],
  );

  const handleDemolish = React.useCallback(
    (floor: number, col: number) => {
      demolishAt(floor, col);
    },
    [demolishAt],
  );

  return (
    <group name="tower-rooms">
      {rooms.map((room) => {
        const isSelected = selected?.kind === "room" && selected.id === room.id;
        const overlayColor = getOverlayColor(
          overlayMode as OverlayMode,
          room,
          floorStats as Record<number, FloorTrafficStats>,
        );
        return (
          <SingleRoom
            key={room.id}
            room={room}
            isSelected={isSelected}
            activeTool={activeTool}
            overlayColor={overlayColor}
            nightGlow={nightGlow}
            toonMap={toonMap}
            onSelect={handleSelect}
            onDemolish={handleDemolish}
          />
        );
      })}
      <TowerRoofCrown rooms={rooms} toonMap={toonMap} />
      <FloorMarkers floors={markerFloors} toonMap={toonMap} />
    </group>
  );
}
