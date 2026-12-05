"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  MIN_FLOOR,
  ROOM_DEFS,
  TILE_SIZE,
  TOWER_DEPTH,
  TOWER_WIDTH,
  colToWorldX,
  floorToWorldY,
  formatFloorLabel,
  rowToWorldZ,
} from "@/game/constants";
import type { LiftShaft, OverlayMode, RoomInstance } from "@/game/types";
import { getRoomDoor } from "@/game/pathfinding";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  COMMERCIAL_VARIANTS,
  MALL_VARIANTS,
  RESIDENTIAL_VARIANTS,
  dirToRotationY,
  getBadgeTexture,
  getOverlayColor,
  getSkyPalette,
  getSpeechBubbleTexture,
  getToonGradientMap,
} from "./CartoonMaterials";

interface RoomMeshProps {
  room: RoomInstance;
  isSelected: boolean;
  isActiveSlice: boolean;
  cutawayEnabled: boolean;
  overlayColor: string | null;
  nightGlow: number;
  doorOffset: number;
  onSelect: (id: string) => void;
  onDemolish: (floor: number, col: number, row: number) => void;
}

const RoomMesh = React.memo(function RoomMesh({
  room,
  isSelected,
  isActiveSlice,
  cutawayEnabled,
  overlayColor,
  nightGlow,
  doorOffset,
  onSelect,
  onDemolish,
}: RoomMeshProps) {
  const gradMap = useMemo(() => getToonGradientMap(), []);
  const disconnectTex = useMemo(
    () => getSpeechBubbleTexture("?", "#f59e0b", "#1e293b", "#ffffff"),
    [],
  );
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const selectMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const warnRef = useRef<THREE.Sprite | null>(null);

  const w = room.width * TILE_SIZE;
  const d = room.depth * TILE_SIZE;
  const centerX = colToWorldX(room.col + (room.width - 1) / 2);
  const centerZ = rowToWorldZ(room.row + (room.depth - 1) / 2);
  const baseY = floorToWorldY(room.floor);

  // Low diorama cutaway walls when viewing active slice so bird's-eye interior is unobstructed
  const wallH = isActiveSlice
    ? FLOOR_HEIGHT * 0.56
    : cutawayEnabled
      ? FLOOR_HEIGHT * 0.88
      : FLOOR_HEIGHT * 0.78;
  const backWallH = isActiveSlice ? FLOOR_HEIGHT * 0.72 : wallH;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (selectMatRef.current && isSelected) {
      selectMatRef.current.opacity = 0.55 + Math.sin(t * 6) * 0.25;
    }
    if (warnRef.current && !room.connected) {
      warnRef.current.position.y = wallH + 0.85 + Math.sin(t * 4.5) * 0.14;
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
  const isFlat = room.type === "corridor" || room.type === "lobby";
  const doorRotY = dirToRotationY(room.facing);
  const isEW = room.facing === "e" || room.facing === "w";
  // When rotated 90 deg, interior local dimensions swap neatly
  const innerW = isEW ? d : w;
  const innerD = isEW ? w : d;
  const doorwayWidth = TILE_SIZE * 0.82;
  const leftPartitionWidth = innerW / 2 + doorOffset - doorwayWidth / 2;
  const rightPartitionWidth = innerW / 2 - doorOffset - doorwayWidth / 2;

  const mallTheme = MALL_VARIANTS[room.variant % MALL_VARIANTS.length];
  const officeTheme = COMMERCIAL_VARIANTS[room.variant % COMMERCIAL_VARIANTS.length];
  const resTheme = RESIDENTIAL_VARIANTS[room.variant % RESIDENTIAL_VARIANTS.length];

  const floorColor =
    room.type === "corridor"
      ? CARTOON_PALETTE.terrazzoBase
      : room.type === "lobby"
        ? "#fef3c7"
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
                  : "#e2e8f0";

  return (
    <group
      position={[centerX, baseY, centerZ]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Floor slab */}
      <mesh position={[0, 0.06, 0]} receiveShadow castShadow={!isFlat}>
        <boxGeometry args={[w - 0.04, 0.12, d - 0.04]} />
        <meshToonMaterial color={floorColor} gradientMap={gradMap} />
      </mesh>

      {/* Corridor tile details */}
      {room.type === "corridor" && (
        <group>
          <mesh position={[0, 0.125, 0]} receiveShadow>
            <boxGeometry args={[w - 0.24, 0.02, d - 0.24]} />
            <meshToonMaterial color="#f8fafc" gradientMap={gradMap} />
          </mesh>
          {/* Subtle tile border trim */}
          <mesh position={[0, 0.13, 0]}>
            <boxGeometry args={[0.22, 0.015, 0.22]} />
            <meshToonMaterial color="#cbd5e1" gradientMap={gradMap} />
          </mesh>
        </group>
      )}

      {/* Lobby tile details */}
      {room.type === "lobby" && (
        <group>
          <mesh position={[0, 0.128, 0]} receiveShadow>
            <boxGeometry args={[w - 0.22, 0.02, d - 0.22]} />
            <meshToonMaterial color="#fde68a" gradientMap={gradMap} />
          </mesh>
          <mesh position={[0, 0.135, 0]}>
            <boxGeometry args={[w * 0.42, 0.015, d * 0.42]} />
            <meshToonMaterial color="#f59e0b" gradientMap={gradMap} />
          </mesh>
          {/* Occasional corner potted palm for visual variety */}
          {room.variant === 0 && (
            <group position={[w * 0.32, 0.12, -d * 0.32]}>
              <mesh position={[0, 0.16, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.12, 0.32, 8]} />
                <meshToonMaterial color="#d97706" gradientMap={gradMap} />
              </mesh>
              <mesh position={[0, 0.44, 0]} castShadow>
                <dodecahedronGeometry args={[0.24, 0]} />
                <meshToonMaterial color="#22c55e" gradientMap={gradMap} />
              </mesh>
            </group>
          )}
        </group>
      )}

      {/* Escalator / Stairs 1x1 */}
      {room.type === "stairs" && (
        <group>
          {Array.from({ length: 7 }).map((_, i) => {
            const frac = i / 7;
            return (
              <mesh
                key={i}
                position={[0, 0.22 + frac * (FLOOR_HEIGHT - 0.3), -d * 0.38 + frac * (d * 0.76)]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[w * 0.66, 0.24, d * 0.18]} />
                <meshToonMaterial
                  color={i % 2 === 0 ? "#cbd5e1" : "#94a3b8"}
                  gradientMap={gradMap}
                />
              </mesh>
            );
          })}
          {/* Side escalator railings */}
          {[-w * 0.36, w * 0.36].map((rx, idx) => (
            <mesh
              key={idx}
              position={[rx, FLOOR_HEIGHT * 0.5, 0]}
              rotation={[-Math.atan2(FLOOR_HEIGHT * 0.85, d * 0.78), 0, 0]}
            >
              <boxGeometry args={[0.08, 0.12, Math.hypot(FLOOR_HEIGHT * 0.85, d * 0.78)]} />
              <meshToonMaterial color="#6366f1" gradientMap={gradMap} />
            </mesh>
          ))}
        </group>
      )}

      {/* Enclosed 2D Room Shell + Procedural Cartoon Furniture (oriented toward room.facing!) */}
      {!isFlat && room.type !== "stairs" && (
        <group rotation={[0, doorRotY, 0]}>
          {/* Back wall (-Z in local room space) */}
          <mesh position={[0, backWallH / 2 + 0.1, -innerD / 2 + 0.08]} castShadow receiveShadow>
            <boxGeometry args={[innerW - 0.08, backWallH, 0.14]} />
            <meshToonMaterial
              color={
                room.type === "carpark"
                  ? "#475569"
                  : room.type === "mall"
                    ? mallTheme.wall
                    : room.type === "commercial"
                      ? officeTheme.wall
                      : room.type === "residential"
                        ? resTheme.wall
                        : "#fed7aa"
              }
              gradientMap={gradMap}
            />
          </mesh>

          {/* Left & Right side walls */}
          {[-innerW / 2 + 0.08, innerW / 2 - 0.08].map((sx, idx) => (
            <mesh key={idx} position={[sx, wallH / 2 + 0.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.14, wallH, innerD - 0.08]} />
              <meshToonMaterial
                color={
                  room.type === "carpark"
                    ? "#64748b"
                    : room.type === "commercial"
                      ? officeTheme.wall
                      : "#fff7ed"
                }
                gradientMap={gradMap}
              />
            </mesh>
          ))}

          {/* Front partition walls with wide doorway opening facing corridor (+Z) */}
          {room.type !== "carpark" && (
            <>
              <mesh
                position={[-innerW / 2 + leftPartitionWidth / 2, wallH * 0.42 + 0.1, innerD / 2 - 0.08]}
                castShadow
              >
                <boxGeometry args={[leftPartitionWidth, wallH * 0.84, 0.12]} />
                <meshToonMaterial color={def.accentColor} gradientMap={gradMap} />
              </mesh>
              <mesh
                position={[innerW / 2 - rightPartitionWidth / 2, wallH * 0.42 + 0.1, innerD / 2 - 0.08]}
                castShadow
              >
                <boxGeometry args={[rightPartitionWidth, wallH * 0.84, 0.12]} />
                <meshToonMaterial color={def.accentColor} gradientMap={gradMap} />
              </mesh>
              <mesh position={[doorOffset, 0.14, innerD / 2 - 0.08]}>
                <boxGeometry args={[doorwayWidth, 0.04, 0.28]} />
                <meshToonMaterial color={def.accentColor} gradientMap={gradMap} />
              </mesh>
            </>
          )}

          {/* CAR PARK (2x2) interior: 4 bay stripes, wheel stops, safety pillars */}
          {room.type === "carpark" && (
            <group>
              {/* Center divider line + slot lines */}
              <mesh position={[0, 0.13, 0]}>
                <boxGeometry args={[0.08, 0.015, innerD - 0.5]} />
                <meshBasicMaterial color="#facc15" />
              </mesh>
              <mesh position={[0, 0.13, 0]}>
                <boxGeometry args={[innerW - 0.5, 0.015, 0.08]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
              {/* Wheel stops */}
              {[-innerW * 0.25, innerW * 0.25].map((wx, i) => (
                <mesh key={i} position={[wx, 0.18, -innerD * 0.36]}>
                  <boxGeometry args={[0.9, 0.12, 0.14]} />
                  <meshToonMaterial color="#facc15" gradientMap={gradMap} />
                </mesh>
              ))}
              {/* Safety yellow/black front corner bollards */}
              {[-innerW / 2 + 0.26, innerW / 2 - 0.26].map((px, i) => (
                <mesh key={i} position={[px, 0.55, innerD / 2 - 0.22]} castShadow>
                  <cylinderGeometry args={[0.12, 0.12, 0.9, 8]} />
                  <meshToonMaterial color="#facc15" gradientMap={gradMap} />
                </mesh>
              ))}
              {/* Overhead fluorescent light bar */}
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
              {/* Striped cartoon awning over front doorway */}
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
                >
                  <boxGeometry args={[(innerW - 0.2) / 5, 0.1, 0.52]} />
                  <meshToonMaterial
                    color={i % 2 === 0 ? mallTheme.awningA : mallTheme.awningB}
                    gradientMap={gradMap}
                  />
                </mesh>
              ))}
              {/* Checkout counter */}
              <mesh position={[-innerW * 0.24, 0.48, -innerD * 0.24]} castShadow>
                <boxGeometry args={[innerW * 0.36, 0.72, 0.55]} />
                <meshToonMaterial color={mallTheme.accent} gradientMap={gradMap} />
              </mesh>
              {/* Display shelves & colorful merchandise */}
              <mesh position={[innerW * 0.22, 0.45, -innerD * 0.22]} castShadow>
                <boxGeometry args={[innerW * 0.32, 0.65, 0.52]} />
                <meshToonMaterial color={mallTheme.rack} gradientMap={gradMap} />
              </mesh>
              <mesh position={[innerW * 0.16, 0.86, -innerD * 0.22]}>
                <boxGeometry args={[0.26, 0.24, 0.26]} />
                <meshToonMaterial color="#facc15" gradientMap={gradMap} />
              </mesh>
              <mesh position={[innerW * 0.28, 0.88, -innerD * 0.22]}>
                <boxGeometry args={[0.22, 0.28, 0.22]} />
                <meshToonMaterial color="#38bdf8" gradientMap={gradMap} />
              </mesh>
            </group>
          )}

          {/* FOOD COURT / CAFE (2x2) interior: counter, round tables, colorful stools */}
          {room.type === "foodcourt" && (
            <group>
              {/* Kitchen counter along back */}
              <mesh position={[0, 0.48, -innerD * 0.3]} castShadow>
                <boxGeometry args={[innerW * 0.72, 0.72, 0.55]} />
                <meshToonMaterial color="#f97316" gradientMap={gradMap} />
              </mesh>
              {/* Menu board on back wall */}
              <mesh position={[0, backWallH * 0.68, -innerD / 2 + 0.19]}>
                <boxGeometry args={[innerW * 0.52, 0.42, 0.06]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive="#fb923c"
                  emissiveIntensity={0.25 + nightGlow * 0.45}
                />
              </mesh>
              {/* Two cute round cafe tables with stools */}
              {[-innerW * 0.22, innerW * 0.22].map((tx, i) => (
                <group key={i} position={[tx, 0.12, innerD * 0.12]}>
                  <mesh position={[0, 0.38, 0]} castShadow>
                    <cylinderGeometry args={[0.42, 0.42, 0.08, 12]} />
                    <meshToonMaterial color="#fff7ed" gradientMap={gradMap} />
                  </mesh>
                  <mesh position={[0, 0.19, 0]}>
                    <cylinderGeometry args={[0.07, 0.12, 0.38, 8]} />
                    <meshToonMaterial color="#475569" gradientMap={gradMap} />
                  </mesh>
                  {[-0.48, 0.48].map((sx, j) => (
                    <mesh key={j} position={[sx, 0.2, 0]} castShadow>
                      <cylinderGeometry args={[0.14, 0.14, 0.36, 8]} />
                      <meshToonMaterial
                        color={(i + j) % 2 === 0 ? "#fb7185" : "#38bdf8"}
                        gradientMap={gradMap}
                      />
                    </mesh>
                  ))}
                </group>
              ))}
            </group>
          )}

          {/* COMMERCIAL OFFICE (3x2) interior: desks, glowing monitors, swivel chairs, plant */}
          {room.type === "commercial" && (
            <group>
              {[-innerW * 0.28, 0, innerW * 0.28].map((dx, i) => (
                <group key={i} position={[dx, 0.12, -innerD * 0.16]}>
                  {/* Desk */}
                  <mesh position={[0, 0.38, 0]} castShadow>
                    <boxGeometry args={[1.15, 0.09, 0.62]} />
                    <meshToonMaterial color={officeTheme.desk} gradientMap={gradMap} />
                  </mesh>
                  {/* Glowing computer monitor */}
                  <mesh position={[0, 0.62, -0.14]}>
                    <boxGeometry args={[0.46, 0.3, 0.06]} />
                    <meshStandardMaterial
                      color="#38bdf8"
                      emissive="#38bdf8"
                      emissiveIntensity={0.45 + nightGlow * 0.9}
                    />
                  </mesh>
                  {/* Office chair */}
                  <mesh position={[0, 0.28, 0.38]} castShadow>
                    <boxGeometry args={[0.38, 0.38, 0.34]} />
                    <meshToonMaterial color={officeTheme.chair} gradientMap={gradMap} />
                  </mesh>
                </group>
              ))}
              {/* Corner office plant */}
              <group position={[innerW * 0.38, 0.12, innerD * 0.24]}>
                <mesh position={[0, 0.18, 0]} castShadow>
                  <cylinderGeometry args={[0.16, 0.13, 0.34, 8]} />
                  <meshToonMaterial color="#e2e8f0" gradientMap={gradMap} />
                </mesh>
                <mesh position={[0, 0.48, 0]} castShadow>
                  <dodecahedronGeometry args={[0.26, 0]} />
                  <meshToonMaterial color="#22c55e" gradientMap={gradMap} />
                </mesh>
              </group>
            </group>
          )}

          {/* RESIDENTIAL CONDO (3x2) interior: bedroom, sofa, rug, glowing warm floor lamp */}
          {room.type === "residential" && (
            <group>
              {/* Cozy rug */}
              <mesh position={[innerW * 0.18, 0.13, 0.06]}>
                <boxGeometry args={[1.65, 0.02, 1.25]} />
                <meshToonMaterial color={resTheme.rug} gradientMap={gradMap} />
              </mesh>
              {/* Bed on left side */}
              <group position={[-innerW * 0.26, 0.12, -innerD * 0.16]}>
                <mesh position={[0, 0.22, 0]} castShadow>
                  <boxGeometry args={[1.35, 0.36, 1.55]} />
                  <meshToonMaterial color={resTheme.fabric} gradientMap={gradMap} />
                </mesh>
                <mesh position={[0, 0.44, -0.52]}>
                  <boxGeometry args={[1.1, 0.16, 0.36]} />
                  <meshToonMaterial color="#ffffff" gradientMap={gradMap} />
                </mesh>
              </group>
              {/* Sofa on right side */}
              <group position={[innerW * 0.2, 0.12, -innerD * 0.24]}>
                <mesh position={[0, 0.24, 0]} castShadow>
                  <boxGeometry args={[1.45, 0.38, 0.62]} />
                  <meshToonMaterial color={resTheme.accent} gradientMap={gradMap} />
                </mesh>
                <mesh position={[0, 0.46, -0.22]} castShadow>
                  <boxGeometry args={[1.45, 0.32, 0.18]} />
                  <meshToonMaterial color={resTheme.accent} gradientMap={gradMap} />
                </mesh>
              </group>
              {/* Cozy standing lamp (glows warmly at night) */}
              <group position={[innerW * 0.39, 0.12, -innerD * 0.28]}>
                <mesh position={[0, 0.45, 0]}>
                  <cylinderGeometry args={[0.04, 0.06, 0.88, 6]} />
                  <meshToonMaterial color="#78350f" gradientMap={gradMap} />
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

          {/* POWER & HVAC PLANT (2x2) interior: Factorio-style generator chassis, glowing coils & cooling fan */}
          {room.type === "utility" && (
            <group>
              {/* Main turbine / generator block */}
              <mesh position={[-innerW * 0.16, 0.56, -innerD * 0.1]} castShadow>
                <boxGeometry args={[innerW * 0.44, 0.92, innerD * 0.52]} />
                <meshToonMaterial color="#059669" gradientMap={gradMap} />
              </mesh>
              {/* Glowing emerald power capacitor coils */}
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
              {/* Yellow/dark industrial safety collar */}
              <mesh position={[-innerW * 0.16, 1.06, -innerD * 0.1]}>
                <cylinderGeometry args={[0.42, 0.46, 0.12, 12]} />
                <meshToonMaterial color="#facc15" gradientMap={gradMap} />
              </mesh>
              {/* Cooling fan blades on top */}
              <mesh position={[-innerW * 0.16, 1.14, -innerD * 0.1]}>
                <boxGeometry args={[0.72, 0.05, 0.12]} />
                <meshToonMaterial color="#1e293b" gradientMap={gradMap} />
              </mesh>
              <mesh position={[-innerW * 0.16, 1.14, -innerD * 0.1]}>
                <boxGeometry args={[0.12, 0.05, 0.72]} />
                <meshToonMaterial color="#1e293b" gradientMap={gradMap} />
              </mesh>
            </group>
          )}
        </group>
      )}

      {/* Heatmap / Zone Overlay Wash */}
      {overlayColor && (
        <mesh position={[0, isFlat ? 0.16 : wallH * 0.52, 0]}>
          <boxGeometry args={[w - 0.08, isFlat ? 0.08 : wallH * 0.96, d - 0.08]} />
          <meshBasicMaterial color={overlayColor} transparent opacity={0.34} depthWrite={false} />
        </mesh>
      )}

      {/* Disconnected Room Warning ("Needs Corridor!") */}
      {!room.connected && disconnectTex && (
        <sprite ref={warnRef} position={[0, wallH + 0.85, 0]} scale={[1.15, 0.68, 1]}>
          <spriteMaterial map={disconnectTex} transparent depthTest={false} />
        </sprite>
      )}

      {/* Selected Room Highlight */}
      {isSelected && (
        <mesh position={[0, (isFlat ? 0.45 : wallH) / 2 + 0.12, 0]}>
          <boxGeometry args={[w + 0.16, (isFlat ? 0.5 : wallH) + 0.18, d + 0.16]} />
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
  maxBuiltFloor,
  activeFloor,
  cutawayEnabled,
}: {
  maxBuiltFloor: number;
  activeFloor: number;
  cutawayEnabled: boolean;
}) {
  const topFloor = cutawayEnabled ? activeFloor : Math.max(activeFloor, maxBuiltFloor);
  const floors = useMemo(() => {
    const arr: number[] = [];
    for (let f = MIN_FLOOR; f <= topFloor; f++) {
      arr.push(f);
    }
    return arr;
  }, [topFloor]);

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
 * Full-Tower architectural floor slabs & rooftop crown when viewing the whole building.
 */
function TowerStructureSlabs({
  maxBuiltFloor,
  cutawayEnabled,
}: {
  maxBuiltFloor: number;
  cutawayEnabled: boolean;
}) {
  const gradMap = useMemo(() => getToonGradientMap(), []);

  if (cutawayEnabled) return null;

  return (
    <group>
      {/* Rooftop parapet & blinking aviation beacon above top floor */}
      <group position={[0, floorToWorldY(maxBuiltFloor + 1), 0]}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <boxGeometry args={[TOWER_WIDTH + 0.5, 0.28, TOWER_DEPTH + 0.5]} />
          <meshToonMaterial color={CARTOON_PALETTE.trimCream} gradientMap={gradMap} />
        </mesh>
        {/* Rooftop spire */}
        <mesh position={[0, 1.35, -TOWER_DEPTH * 0.25]} castShadow>
          <cylinderGeometry args={[0.1, 0.26, 2.2, 8]} />
          <meshToonMaterial color="#64748b" gradientMap={gradMap} />
        </mesh>
        <mesh position={[0, 2.55, -TOWER_DEPTH * 0.25]}>
          <sphereGeometry args={[0.2, 10, 10]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.2} />
        </mesh>
      </group>
    </group>
  );
}

/** Leave real openings for lift wells instead of drawing concrete through cabins. */
function FloorSlab({ floor, activeFloor, lifts }: { floor: number; activeFloor: number; lifts: LiftShaft[] }) {
  const holesKey = lifts
    .filter((shaft) => shaft.minFloor <= floor && shaft.maxFloor >= floor)
    .map((shaft) => `${shaft.col},${shaft.row}`).sort().join(";");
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
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, floorToWorldY(floor) - 0.1, 0]} receiveShadow>
      <meshToonMaterial color={floor < 0 ? "#475569" : floor === activeFloor ? "#e2e8f0" : "#cbd5e1"} gradientMap={getToonGradientMap()} />
    </mesh>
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

  const doorOffsets = useMemo(() => new Map(rooms.map(room => {
    if (ROOM_DEFS[room.type].walkable) return [room.id, 0] as const;
    const door = getRoomDoor(room, rooms);
    if (!door) return [room.id, 0] as const;
    const dx = (door.col - room.col - (room.width - 1) / 2) * TILE_SIZE;
    const dz = (door.row - room.row - (room.depth - 1) / 2) * TILE_SIZE;
    const angle = dirToRotationY(room.facing);
    return [room.id, dx * Math.cos(angle) - dz * Math.sin(angle)] as const;
  })), [rooms]);

  const visibleRooms = useMemo(() => {
    if (!cutawayEnabled) return rooms;
    return rooms.filter((r) => r.floor <= activeFloor);
  }, [rooms, cutawayEnabled, activeFloor]);

  const maxBuiltFloor = useMemo(() => {
    let m = 0;
    for (const r of rooms) {
      if (r.floor > m) m = r.floor;
    }
    return m;
  }, [rooms]);

  // Subtle base concrete slab for built floors under cutaway so empty 10x10 tiles look grounded
  const visibleBuiltFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of visibleRooms) set.add(r.floor);
    set.add(activeFloor);
    return Array.from(set).sort((a, b) => a - b);
  }, [visibleRooms, activeFloor]);

  return (
    <group>
      {/* Structural floor plates */}
      {visibleBuiltFloors.map((f) => (
        <FloorSlab key={`slab-${f}`} floor={f} activeFloor={activeFloor} lifts={lifts} />
      ))}

      {visibleRooms.map((room) => (
        <RoomMesh
          key={room.id}
          room={room}
          isSelected={selected?.kind === "room" && selected.id === room.id}
          isActiveSlice={cutawayEnabled && room.floor === activeFloor}
          cutawayEnabled={cutawayEnabled}
          overlayColor={getOverlayColor(overlayMode as OverlayMode, room, floorStats)}
          nightGlow={nightGlow}
          doorOffset={doorOffsets.get(room.id) ?? 0}
          onSelect={(id) => setSelected({ kind: "room", id })}
          onDemolish={(floor, col, row) => demolishAt(floor, col, row)}
        />
      ))}

      <TowerStructureSlabs maxBuiltFloor={maxBuiltFloor} cutawayEnabled={cutawayEnabled} />
      <FloorNumberMarkers
        maxBuiltFloor={maxBuiltFloor}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
      />
    </group>
  );
}
