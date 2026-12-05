"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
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
import { getLiftDoorCell, getRoomDoor } from "@/game/pathfinding";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  COMMERCIAL_VARIANTS,
  INK_OUTLINE_COLOR,
  MALL_VARIANTS,
  RESIDENTIAL_VARIANTS,
  dirToRotationY,
  getBadgeTexture,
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

interface RoomMeshProps {
  room: RoomInstance;
  isSelected: boolean;
  isActiveSlice: boolean;
  cutawayEnabled: boolean;
  overlayColor: string | null;
  nightGlow: number;
  doorOffset: number;
  neighborMask: number;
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
  neighborMask,
  onSelect,
  onDemolish,
}: RoomMeshProps) {
  const disconnectTex = useMemo(
    () => getSpeechBubbleTexture("?", "#f59e0b", "#1e293b", "#ffffff"),
    [],
  );
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const selectMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const warnRef = useRef<THREE.Sprite | null>(null);

  // Refs for animated facility parts (security beacon, cinema screen, helicopter rotors & lights)
  const securityBeaconRef = useRef<THREE.Group | null>(null);
  const cinemaScreenMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const heliGroupRef = useRef<THREE.Group | null>(null);
  const mainRotorRef = useRef<THREE.Group | null>(null);
  const tailRotorRef = useRef<THREE.Group | null>(null);
  const padLightMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const utilFanRef = useRef<THREE.Group | null>(null);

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
                  : room.type === "security"
                    ? "#dbeafe"
                    : room.type === "hotel"
                      ? "#f5f3ff"
                      : room.type === "cinema"
                        ? "#3b0764"
                        : room.type === "helipad"
                          ? "#64748b"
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
            : room.type === "security"
              ? "#bfdbfe"
              : room.type === "hotel"
                ? "#ede9fe"
                : room.type === "cinema"
                  ? "#881337"
                  : room.type === "utility"
                    ? "#d1fae5"
                    : "#fed7aa";

  const sideWallColor =
    room.type === "carpark"
      ? "#64748b"
      : room.type === "commercial"
        ? officeTheme.wall
        : room.type === "security"
          ? "#dbeafe"
          : room.type === "hotel"
            ? "#f3e8ff"
            : room.type === "cinema"
              ? "#4c0519"
              : "#fff7ed";

  // 4-bit neighbor flags for seamless corridor/lobby runners
  const hasN = (neighborMask & MASK_N) !== 0;
  const hasE = (neighborMask & MASK_E) !== 0;
  const hasS = (neighborMask & MASK_S) !== 0;
  const hasW = (neighborMask & MASK_W) !== 0;
  const neighborCount = (hasN ? 1 : 0) + (hasE ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0);

  const runnerW = TILE_SIZE * 0.48;
  const runnerTrimW = runnerW + 0.14;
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

      {/* Auto-tiled Corridor: continuous terrazzo runner strips (straight, L, T, 4-way plaza) */}
      {room.type === "corridor" && (
        <group>
          {/* Outer subtle slate border trim under hub & connected arms */}
          <mesh position={[0, 0.124, 0]} receiveShadow material={getToonMaterial("#cbd5e1")}>
            <boxGeometry args={[runnerTrimW, 0.016, runnerTrimW]} />
          </mesh>
          {/* Central terrazzo runner hub */}
          <mesh position={[0, 0.132, 0]} receiveShadow material={getToonMaterial("#f8fafc")}>
            <boxGeometry args={[runnerW, 0.018, runnerW]} />
          </mesh>

          {hasN && (
            <group>
              <mesh
                position={[0, 0.124, -armOffset]}
                receiveShadow
                material={getToonMaterial("#cbd5e1")}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, -armOffset]}
                receiveShadow
                material={getToonMaterial("#f8fafc")}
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
                material={getToonMaterial("#cbd5e1")}
              >
                <boxGeometry args={[runnerTrimW, 0.016, armLen]} />
              </mesh>
              <mesh
                position={[0, 0.132, armOffset]}
                receiveShadow
                material={getToonMaterial("#f8fafc")}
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
                material={getToonMaterial("#cbd5e1")}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[armOffset, 0.132, 0]}
                receiveShadow
                material={getToonMaterial("#f8fafc")}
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
                material={getToonMaterial("#cbd5e1")}
              >
                <boxGeometry args={[armLen, 0.016, runnerTrimW]} />
              </mesh>
              <mesh
                position={[-armOffset, 0.132, 0]}
                receiveShadow
                material={getToonMaterial("#f8fafc")}
              >
                <boxGeometry args={[armLen, 0.018, runnerW]} />
              </mesh>
            </group>
          )}

          {/* Plaza medallion at T-junctions & 4-way intersections, subtle center dot otherwise */}
          {neighborCount >= 3 ? (
            <mesh
              position={[0, 0.143, 0]}
              rotation={[0, Math.PI / 4, 0]}
              material={getToonMaterial("#94a3b8")}
            >
              <boxGeometry args={[0.42, 0.012, 0.42]} />
            </mesh>
          ) : (
            <mesh position={[0, 0.142, 0]} material={getToonMaterial("#cbd5e1")}>
              <boxGeometry args={[0.18, 0.01, 0.18]} />
            </mesh>
          )}
        </group>
      )}

      {/* Auto-tiled Lobby / Sky Lobby: plush gold carpet runners connecting adjacent tiles */}
      {room.type === "lobby" && (
        <group>
          <mesh position={[0, 0.125, 0]} receiveShadow material={getToonMaterial("#fde68a")}>
            <boxGeometry args={[w - 0.12, 0.018, d - 0.12]} />
          </mesh>
          {/* Central gold carpet hub */}
          <mesh position={[0, 0.134, 0]} receiveShadow material={getToonMaterial("#f59e0b")}>
            <boxGeometry args={[runnerW * 1.05, 0.016, runnerW * 1.05]} />
          </mesh>
          {hasN && (
            <mesh position={[0, 0.134, -armOffset]} material={getToonMaterial("#f59e0b")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasS && (
            <mesh position={[0, 0.134, armOffset]} material={getToonMaterial("#f59e0b")}>
              <boxGeometry args={[runnerW * 0.85, 0.016, armLen]} />
            </mesh>
          )}
          {hasE && (
            <mesh position={[armOffset, 0.134, 0]} material={getToonMaterial("#f59e0b")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {hasW && (
            <mesh position={[-armOffset, 0.134, 0]} material={getToonMaterial("#f59e0b")}>
              <boxGeometry args={[armLen, 0.016, runnerW * 0.85]} />
            </mesh>
          )}
          {/* Golden diamond inlay */}
          <mesh
            position={[0, 0.144, 0]}
            rotation={[0, Math.PI / 4, 0]}
            material={getToonMaterial("#fef08a")}
          >
            <boxGeometry args={[0.42, 0.012, 0.42]} />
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
          {Array.from({ length: 7 }).map((_, i) => {
            const frac = i / 7;
            return (
              <mesh
                key={i}
                position={[0, 0.22 + frac * (FLOOR_HEIGHT - 0.3), d * 0.36 - frac * (d * 0.72)]}
                castShadow
                receiveShadow
                material={getToonMaterial(i % 2 === 0 ? "#cbd5e1" : "#94a3b8")}
              >
                <boxGeometry args={[w * 0.66, 0.24, d * 0.18]} />
              </mesh>
            );
          })}
          {/* Side escalator railings */}
          {[-w * 0.36, w * 0.36].map((rx, idx) => (
            <mesh
              key={idx}
              position={[rx, FLOOR_HEIGHT * 0.5, 0]}
              rotation={[Math.atan2(FLOOR_HEIGHT * 0.85, d * 0.76), 0, 0]}
              material={getToonMaterial("#6366f1")}
            >
              <boxGeometry args={[0.08, 0.12, Math.hypot(FLOOR_HEIGHT * 0.85, d * 0.76)]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
          ))}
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

          {/* COMMERCIAL OFFICE (3x2) interior: desks, glowing monitors, swivel chairs, plant */}
          {room.type === "commercial" && (
            <group>
              {[-innerW * 0.28, 0, innerW * 0.28].map((dx, i) => (
                <group key={i} position={[dx, 0.12, -innerD * 0.16]}>
                  <mesh
                    position={[0, 0.38, 0]}
                    castShadow
                    material={getToonMaterial(officeTheme.desk)}
                  >
                    <boxGeometry args={[1.15, 0.09, 0.62]} />
                  </mesh>
                  <mesh position={[0, 0.62, -0.14]}>
                    <boxGeometry args={[0.46, 0.3, 0.06]} />
                    <meshStandardMaterial
                      color="#38bdf8"
                      emissive="#38bdf8"
                      emissiveIntensity={0.45 + nightGlow * 0.9}
                    />
                  </mesh>
                  <mesh
                    position={[0, 0.28, 0.38]}
                    castShadow
                    material={getToonMaterial(officeTheme.chair)}
                  >
                    <boxGeometry args={[0.38, 0.38, 0.34]} />
                  </mesh>
                </group>
              ))}
              <group position={[innerW * 0.38, 0.12, innerD * 0.24]}>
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

          {/* HOTEL SUITE (2x2): plush purple/gold king bed, headboard & pillows, warm bedside lamps, luggage rack & carpet! */}
          {room.type === "hotel" && (
            <group>
              {/* Cozy patterned royal purple & gold carpet */}
              <mesh position={[0, 0.13, 0.08]} material={getToonMaterial("#7e22ce")}>
                <boxGeometry args={[innerW * 0.76, 0.02, innerD * 0.68]} />
              </mesh>
              <mesh position={[0, 0.142, 0.08]} material={getToonMaterial("#fde047")}>
                <boxGeometry args={[innerW * 0.62, 0.015, innerD * 0.52]} />
              </mesh>
              <mesh position={[0, 0.148, 0.08]} material={getToonMaterial("#a855f7")}>
                <boxGeometry args={[innerW * 0.5, 0.014, innerD * 0.4]} />
              </mesh>

              {/* Plush purple & gold king bed */}
              <group position={[-innerW * 0.06, 0.12, -innerD * 0.1]}>
                {/* Bed frame */}
                <mesh position={[0, 0.18, 0]} castShadow material={getToonMaterial("#581c87")}>
                  <boxGeometry args={[1.76, 0.28, 1.88]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Plush purple duvet */}
                <mesh position={[0, 0.36, 0.06]} castShadow material={getToonMaterial("#9333ea")}>
                  <boxGeometry args={[1.66, 0.22, 1.72]} />
                </mesh>
                {/* Golden bed runner / throw at foot */}
                <mesh position={[0, 0.48, 0.56]} material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[1.68, 0.06, 0.48]} />
                </mesh>
                {/* Tall upholstered headboard */}
                <mesh
                  position={[0, 0.64, -0.92]}
                  castShadow
                  material={getToonMaterial("#581c87")}
                >
                  <boxGeometry args={[1.82, 0.96, 0.16]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                {/* Gold crown trim along headboard top */}
                <mesh position={[0, 1.13, -0.92]} material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[1.86, 0.08, 0.2]} />
                </mesh>
                {/* Two fluffy cream pillows */}
                {[-0.42, 0.42].map((px, idx) => (
                  <mesh
                    key={idx}
                    position={[px, 0.52, -0.62]}
                    castShadow
                    material={getToonMaterial("#fffbeb")}
                  >
                    <boxGeometry args={[0.68, 0.18, 0.38]} />
                  </mesh>
                ))}
              </group>

              {/* Matching nightstands & glowing warm bedside lamps */}
              {[-innerW * 0.36, innerW * 0.24].map((nx, idx) => (
                <group key={idx} position={[nx, 0.12, -innerD * 0.32]}>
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
              ))}

              {/* Luggage rack + cute suitcase on right side */}
              <group position={[innerW * 0.33, 0.12, innerD * 0.18]}>
                <mesh position={[0, 0.18, 0]} castShadow material={getToonMaterial("#b45309")}>
                  <boxGeometry args={[0.52, 0.08, 0.76]} />
                </mesh>
                <mesh position={[0, 0.09, -0.28]} material={getToonMaterial("#78350f")}>
                  <boxGeometry args={[0.46, 0.18, 0.06]} />
                </mesh>
                <mesh position={[0, 0.09, 0.28]} material={getToonMaterial("#78350f")}>
                  <boxGeometry args={[0.46, 0.18, 0.06]} />
                </mesh>
                {/* Cute coral/gold suitcase */}
                <mesh position={[0, 0.34, 0]} castShadow material={getToonMaterial("#fb7185")}>
                  <boxGeometry args={[0.42, 0.26, 0.58]} />
                  <Edges color={INK_OUTLINE_COLOR} threshold={15} />
                </mesh>
                <mesh position={[0, 0.48, 0]} material={getToonMaterial("#facc15")}>
                  <boxGeometry args={[0.18, 0.06, 0.1]} />
                </mesh>
              </group>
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
        </group>
      )}

      {/* Automatic Nighttime Interior Lighting — warm indoor lights switch ON at dusk/night! */}
      {nightGlow > 0.12 && room.connected && !isHelipad && (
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
      {overlayColor && (
        <mesh position={[0, isFlat ? 0.16 : wallH * 0.52, 0]}>
          <boxGeometry args={[w - 0.08, isFlat ? 0.08 : wallH * 0.96, d - 0.08]} />
          <meshBasicMaterial color={overlayColor} transparent opacity={0.34} depthWrite={false} />
        </mesh>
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
 * Full-Tower Glass Curtain-Wall Facade, Corner Pilasters, Spandrel Trims & Rooftop Crown
 * when cutawayEnabled === false (Full Tower mode). Keeps interiors clearly visible!
 */
function TowerStructureSlabs({
  maxBuiltFloor,
  cutawayEnabled,
  nightGlow,
}: {
  maxBuiltFloor: number;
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

  if (cutawayEnabled) return null;

  const topFloor = Math.max(0, maxBuiltFloor);
  const aboveGroundFloors = topFloor + 1;
  const facadeHeight = aboveGroundFloors * FLOOR_HEIGHT;
  const facadeCenterY = facadeHeight / 2;
  const halfW = TOWER_WIDTH / 2;
  const halfD = TOWER_DEPTH / 2;
  const glassOffset = 0.14;
  const mullionOffsets = [-6.6, -2.2, 2.2, 6.6];

  const spandrelFloors: number[] = [];
  for (let f = 0; f <= topFloor + 1; f++) {
    spandrelFloors.push(f);
  }

  // Translucent sky-glass panel properties (warm golden sheen at night)
  const glassColor = nightGlow > 0.4 ? "#fde68a" : "#7dd3fc";
  const glassEmissive = "#fbbf24";
  const glassEmissiveIntensity = nightGlow * 0.44;
  const glassOpacity = 0.16 + nightGlow * 0.08;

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
          <boxGeometry args={[0.42, facadeHeight + 0.24, 0.42]} />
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

      {/* Sleek Vertical Facade Mullions */}
      {mullionOffsets.map((offset, idx) => (
        <group key={`mullion-${idx}`}>
          {/* North & South */}
          <mesh
            position={[offset, facadeCenterY, -halfD - glassOffset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.08, facadeHeight, 0.08]} />
          </mesh>
          {aboveGroundFloors > 1 && (
            <mesh
              position={[offset, FLOOR_HEIGHT + (facadeHeight - FLOOR_HEIGHT) / 2, halfD + glassOffset]}
              material={getToonMaterial("#cbd5e1")}
            >
              <boxGeometry args={[0.08, facadeHeight - FLOOR_HEIGHT, 0.08]} />
            </mesh>
          )}
          {/* West & East */}
          <mesh
            position={[-halfW - glassOffset, facadeCenterY, offset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.08, facadeHeight, 0.08]} />
          </mesh>
          <mesh
            position={[halfW + glassOffset, facadeCenterY, offset]}
            material={getToonMaterial("#cbd5e1")}
          >
            <boxGeometry args={[0.08, facadeHeight, 0.08]} />
          </mesh>
        </group>
      ))}

      {/* Translucent Tinted Sky-Glass Curtain-Wall Panels (interiors remain clearly visible!) */}
      {/* North face */}
      <mesh position={[0, facadeCenterY, -halfD - glassOffset + 0.02]}>
        <boxGeometry args={[TOWER_WIDTH, facadeHeight - 0.12, 0.05]} />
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
        <boxGeometry args={[0.05, facadeHeight - 0.12, TOWER_DEPTH]} />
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
        <boxGeometry args={[0.05, facadeHeight - 0.12, TOWER_DEPTH]} />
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
      {/* South face above Ground Floor (keeps Ground Lobby front entrance welcoming & open!) */}
      {aboveGroundFloors > 1 && (
        <mesh
          position={[
            0,
            FLOOR_HEIGHT + (facadeHeight - FLOOR_HEIGHT) / 2,
            halfD + glassOffset - 0.02,
          ]}
        >
          <boxGeometry args={[TOWER_WIDTH, facadeHeight - FLOOR_HEIGHT - 0.12, 0.05]} />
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
      )}
      {/* Welcoming Ground Floor South Entrance Canopy */}
      <mesh
        position={[0, FLOOR_HEIGHT - 0.12, halfD + 0.65]}
        castShadow
        material={getToonMaterial("#f59e0b")}
      >
        <boxGeometry args={[TILE_SIZE * 2.6, 0.18, 1.15]} />
        <Edges color={INK_OUTLINE_COLOR} threshold={15} />
      </mesh>

      {/* Rooftop Parapet Crown & Blinking Aviation Beacon above top floor */}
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
    </group>
  );
}

/** Leave real openings for lift wells instead of drawing concrete through cabins. */
function FloorSlab({
  floor,
  activeFloor,
  lifts,
}: {
  floor: number;
  activeFloor: number;
  lifts: LiftShaft[];
}) {
  const holesKey = lifts
    .filter((shaft) => shaft.minFloor <= floor && shaft.maxFloor >= floor)
    .map((shaft) => `${shaft.col},${shaft.row}`)
    .sort()
    .join(";");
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
    // Also mark lift shaft cells reachable from their door cell so corridor runners connect to lift thresholds
    const liftDoorLinks = new Set<string>();
    for (const shaft of lifts) {
      for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) {
        const door = getLiftDoorCell(shaft, f);
        liftDoorLinks.add(`${f}:${door.col}:${door.row}->${shaft.col}:${shaft.row}`);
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
          neighborMask={neighborMasks.get(room.id) ?? 0}
          onSelect={handleSelectRoom}
          onDemolish={handleDemolishRoom}
        />
      ))}

      <TowerStructureSlabs
        maxBuiltFloor={maxBuiltFloor}
        cutawayEnabled={cutawayEnabled}
        nightGlow={nightGlow}
      />
      <FloorNumberMarkers
        maxBuiltFloor={maxBuiltFloor}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
      />
    </group>
  );
}
