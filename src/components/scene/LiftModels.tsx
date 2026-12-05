"use client";

import React, { useCallback, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  LIFT_DEFS,
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
  isExpressStopFloor,
  rowToWorldZ,
} from "@/game/constants";
import type { LiftShaft } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  INK_OUTLINE_COLOR,
  dirToRotationY,
  getBadgeTexture,
  getToonMaterial,
} from "./CartoonMaterials";

const EMPTY_WAITING: Record<number, number> = {};
const LANTERN_TRI_GEOM = new THREE.ConeGeometry(0.085, 0.14, 3);
// Shared unit hazard-stripe block for Service lift frames & cabin trim (scaled per use)
const HAZARD_BLOCK_GEOM = new THREE.BoxGeometry(1, 1, 1);
const SERVICE_AMBER = "#f59e0b";
const SERVICE_STEEL = "#475569";
const SERVICE_DARK = "#1e293b";
const HAZARD_SEGMENTS = 6;

/** Row of alternating amber/black hazard-stripe blocks centered on the origin along X. */
function HazardStripe({
  length,
  height,
  depth,
  position,
}: {
  length: number;
  height: number;
  depth: number;
  position: [number, number, number];
}) {
  const seg = length / HAZARD_SEGMENTS;
  return (
    <group position={position}>
      {Array.from({ length: HAZARD_SEGMENTS }, (_, i) => (
        <mesh
          key={i}
          geometry={HAZARD_BLOCK_GEOM}
          position={[-length / 2 + seg * (i + 0.5), 0, 0]}
          scale={[seg * 0.98, height, depth]}
          material={getToonMaterial(i % 2 === 0 ? SERVICE_AMBER : SERVICE_DARK)}
        />
      ))}
    </group>
  );
}

interface LiftShaftMeshProps {
  shaft: LiftShaft;
  isSelected: boolean;
  waitingByFloor: Record<number, number>;
  skyLobbyFloors: Set<number>;
  activeFloor: number;
  cutawayEnabled: boolean;
  onSelect: (id: string) => void;
  onDemolish: (floor: number, col: number, row: number) => void;
}

const LiftShaftMesh = React.memo(function LiftShaftMesh({
  shaft,
  isSelected,
  waitingByFloor,
  skyLobbyFloors,
  activeFloor,
  cutawayEnabled,
  onSelect,
  onDemolish,
}: LiftShaftMeshProps) {
  const fullBadgeTex = useMemo(() => getBadgeTexture("FULL", "#ef4444", "#ffffff", "#fef2f2"), []);
  const svcBadgeTex = useMemo(
    () => (shaft.type === "service" ? getBadgeTexture("SVC", SERVICE_AMBER, SERVICE_DARK, "#fef3c7") : null),
    [shaft.type],
  );
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const pulleyRef = useRef<THREE.Mesh | null>(null);
  const selectRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const fullGlowRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const carGroupRef = useRef<THREE.Group | null>(null);
  const leftDoorRef = useRef<THREE.Mesh | null>(null);
  const rightDoorRef = useRef<THREE.Mesh | null>(null);
  const cableRef = useRef<THREE.Mesh | null>(null);
  const prevStateRef = useRef<string>(shaft.car.state);
  const prevDirRef = useRef<number>(shaft.car.direction || 1);
  const settleClockRef = useRef<number>(99);

  const isExpress = shaft.type === "express";
  const isService = shaft.type === "service";
  const accentColor = (LIFT_DEFS[shaft.type] ?? LIFT_DEFS.standard).color;
  // Service lifts: gunmetal steel cabin & frame with hazard-amber trim
  const cabinColor = isService ? SERVICE_STEEL : accentColor;
  const shaftX = colToWorldX(shaft.col);
  const shaftZ = rowToWorldZ(shaft.row);
  const doorRotY = dirToRotationY(shaft.doorFacing);

  // ALWAYS show the entire lift well and live lift car position regardless of floor slice!
  const visibleMaxFloor = shaft.maxFloor;
  const activeIntersectsShaft =
    cutawayEnabled && activeFloor >= shaft.minFloor && activeFloor <= shaft.maxFloor;

  const spanFloors = Math.max(1, visibleMaxFloor - shaft.minFloor + 1);
  const shaftHeight = spanFloors * FLOOR_HEIGHT;
  const baseY = floorToWorldY(shaft.minFloor);
  const topY = baseY + shaftHeight;
  const wellSize = TILE_SIZE - 0.16;
  const halfWell = wellSize / 2;
  const carW = wellSize - 0.34;
  const carH = FLOOR_HEIGHT - 0.38;
  const carD = wellSize - 0.34;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);
    const car = shaft.car;

    // Trigger subtle damped floor-leveling settle when the cabin brakes to a stop
    if (car.state === "moving" && car.direction !== 0) {
      prevDirRef.current = car.direction;
    }
    if (prevStateRef.current === "moving" && car.state === "doors_open") {
      settleClockRef.current = 0;
    }
    prevStateRef.current = car.state;
    settleClockRef.current = Math.min(2, settleClockRef.current + dt);

    if (pulleyRef.current) {
      const vel = car.velocity ?? (car.state === "moving" ? (car.direction || 1) * shaft.speedFloorsPerSec : 0);
      if (Math.abs(vel) > 0.01) {
        // Hoist pulley spins proportionally to real lift velocity (accelerates up & winds down smoothly!)
        pulleyRef.current.rotation.z -= dt * vel * 2.6;
      }
    }
    if (selectRef.current && isSelected) {
      selectRef.current.opacity = 0.55 + Math.sin(t * 5.5) * 0.25;
    }
    if (fullGlowRef.current && car.isFull) {
      fullGlowRef.current.opacity = 0.72 + Math.sin(t * 8) * 0.25;
    }

    // Damped spring leveling bounce (~0.045 units over 0.3s) for real elevator weight feel
    const settleT = settleClockRef.current;
    const settleOffset =
      settleT < 0.45
        ? Math.sin(settleT * 19) * Math.exp(-settleT * 9.5) * 0.055 * prevDirRef.current
        : 0;

    // Smoothly track single LiftCar position, doors & tension cable
    const carY = floorToWorldY(car.currentFloor) + 0.14 + settleOffset;
    if (carGroupRef.current) {
      carGroupRef.current.position.y = carY;
    }
    const openProgress = car.doorTimer > 0 ? Math.min(1, car.doorTimer / 0.35) : 0;
    const slideOffset = openProgress * (carW * 0.26);
    if (leftDoorRef.current) {
      leftDoorRef.current.position.x = -carW * 0.23 - slideOffset;
    }
    if (rightDoorRef.current) {
      rightDoorRef.current.position.x = carW * 0.23 + slideOffset;
    }
    if (cableRef.current) {
      const cableBottom = carY + carH;
      const cableLen = Math.max(0.2, topY - cableBottom);
      cableRef.current.scale.y = cableLen;
      cableRef.current.position.y = cableBottom + cableLen / 2;
    }
  });

  const car = shaft.car;
  const capPips = Math.min(car.capacity, 10);
  const filledPips = Math.round((car.passengerIds.length / Math.max(1, car.capacity)) * capPips);

  const servedFloors: number[] = [];
  for (let f = shaft.minFloor; f <= visibleMaxFloor; f++) {
    if (!isExpress || isExpressStopFloor(shaft, f, skyLobbyFloors)) {
      servedFloors.push(f);
    }
  }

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
      onSelect(shaft.id);
    } else if (tool === "demolish") {
      e.stopPropagation();
      onDemolish(activeFloor, shaft.col, shaft.row);
    }
  };

  return (
    <group
      position={[shaftX, 0, shaftZ]}
      rotation={[0, doorRotY, 0]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* 4 vertical corner guide posts */}
      {[
        [-halfWell + 0.08, -halfWell + 0.08],
        [halfWell - 0.08, -halfWell + 0.08],
        [-halfWell + 0.08, halfWell - 0.08],
        [halfWell - 0.08, halfWell - 0.08],
      ].map(([px, pz], idx) => (
        <mesh
          key={idx}
          position={[px, baseY + shaftHeight / 2, pz]}
          castShadow
          material={getToonMaterial(isService ? SERVICE_AMBER : "#334155")}
        >
          <boxGeometry args={[isService ? 0.16 : 0.13, shaftHeight, isService ? 0.16 : 0.13]} />
        </mesh>
      ))}

      {/* Back solid shaft wall (-Z in local space, opposite doorway +Z) */}
      <mesh
        position={[0, baseY + shaftHeight / 2, -halfWell + 0.05]}
        receiveShadow
        material={getToonMaterial(isExpress ? "#1e3a5f" : isService ? "#334155" : "#475569")}
      >
        <boxGeometry args={[wellSize, shaftHeight, 0.1]} />
      </mesh>

      {/* Side frosted glass panels so lift car is clearly visible from bird's-eye angle */}
      {[-halfWell + 0.04, halfWell - 0.04].map((sx, idx) => (
        <mesh key={idx} position={[sx, baseY + shaftHeight / 2, 0]}>
          <boxGeometry args={[0.06, shaftHeight, wellSize - 0.16]} />
          <meshStandardMaterial
            color={isExpress ? "#7dd3fc" : isService ? "#94a3b8" : "#fde68a"}
            transparent
            opacity={0.18}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Pit floor pad */}
      <mesh
        position={[0, baseY + 0.06, 0]}
        receiveShadow
        material={getToonMaterial("#334155")}
      >
        <boxGeometry args={[wellSize, 0.12, wellSize]} />
      </mesh>

      {/* Top motor penthouse with crisp comic ink outlines — ALWAYS visible */}
      <group position={[0, topY, 0]}>
        <mesh
          position={[0, 0.34, 0]}
          castShadow
          material={getToonMaterial(accentColor)}
        >
          <boxGeometry args={[wellSize + 0.12, 0.68, wellSize + 0.12]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh position={[0, 0.72, 0]} material={getToonMaterial("#1e293b")}>
          <boxGeometry args={[wellSize - 0.25, 0.12, wellSize - 0.25]} />
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        {/* Service lift: hazard-striped penthouse band + crisp "SVC" shaft badge */}
        {isService && (
          <>
            <HazardStripe
              length={wellSize + 0.16}
              height={0.14}
              depth={0.04}
              position={[0, 0.1, (wellSize + 0.12) / 2 + 0.02]}
            />
            {svcBadgeTex && (
              <sprite position={[0, 1.22, 0]} scale={[1.1, 0.5, 1]}>
                <spriteMaterial map={svcBadgeTex} transparent depthTest={false} />
              </sprite>
            )}
          </>
        )}
        {/* Spinning hoist pulley */}
        <mesh
          ref={pulleyRef}
          position={[0, 0.34, halfWell - 0.04]}
          rotation={[Math.PI / 2, 0, 0]}
          material={getToonMaterial("#f8fafc")}
        >
          <cylinderGeometry args={[0.24, 0.24, 0.12, 12]} />
        </mesh>
      </group>

      {/* Subtle floor-slice ring where the full shaft intersects activeFloor */}
      {activeIntersectsShaft && (
        <mesh position={[0, floorToWorldY(activeFloor) + 0.08, 0]}>
          <boxGeometry args={[wellSize + 0.14, 0.08, wellSize + 0.14]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={0.55}
            transparent
            opacity={0.75}
          />
        </mesh>
      )}

      {/* Per-floor doorway thresholds, directional hall lanterns (▲ / ▼), queue mats & pressure bar */}
      {servedFloors.map((f) => {
        const fy = floorToWorldY(f);
        const waiting = waitingByFloor[f] ?? 0;
        const showMat = !cutawayEnabled || f === activeFloor;

        const isAtFloor = Math.abs(car.currentFloor - f) < 0.35;
        const approachingUp =
          car.direction === 1 &&
          ((car.state === "moving" &&
            car.currentFloor <= f + 0.15 &&
            (car.targetFloor === null || car.targetFloor >= f)) ||
            (car.state === "doors_open" && isAtFloor));
        const approachingDown =
          car.direction === -1 &&
          ((car.state === "moving" &&
            car.currentFloor >= f - 0.15 &&
            (car.targetFloor === null || car.targetFloor <= f)) ||
            (car.state === "doors_open" && isAtFloor));

        return (
          <group key={f} position={[0, fy, 0]}>
            {/* Doorway threshold sill facing +Z */}
            <mesh
              position={[0, 0.08, halfWell - 0.04]}
              material={getToonMaterial(accentColor)}
            >
              <boxGeometry args={[wellSize - 0.12, 0.1, 0.18]} />
            </mesh>

            {/* Service lift: gunmetal header beam with hazard-amber stripes framing each landing */}
            {isService && (
              <>
                <mesh
                  position={[0, FLOOR_HEIGHT - 0.1, halfWell - 0.02]}
                  material={getToonMaterial(SERVICE_STEEL)}
                >
                  <boxGeometry args={[wellSize, 0.16, 0.12]} />
                </mesh>
                <HazardStripe
                  length={wellSize - 0.1}
                  height={0.1}
                  depth={0.03}
                  position={[0, FLOOR_HEIGHT - 0.1, halfWell + 0.055]}
                />
              </>
            )}

            {/* Hall Lantern Header Box with crisp ▲ / ▼ directional indicators */}
            <group position={[0, FLOOR_HEIGHT - 0.42, halfWell + 0.07]}>
              <mesh material={getToonMaterial("#1e293b")}>
                <boxGeometry args={[0.62, 0.24, 0.08]} />
              </mesh>
              {/* ▲ UP Lantern */}
              <mesh
                geometry={LANTERN_TRI_GEOM}
                position={[-0.14, 0.01, 0.06]}
                rotation={[0, 0, 0]}
              >
                <meshStandardMaterial
                  color={approachingUp ? "#4ade80" : "#334155"}
                  emissive={approachingUp ? "#22c55e" : "#000000"}
                  emissiveIntensity={approachingUp ? 1.8 : 0}
                />
              </mesh>
              {/* ▼ DOWN Lantern */}
              <mesh
                geometry={LANTERN_TRI_GEOM}
                position={[0.14, -0.01, 0.06]}
                rotation={[0, 0, Math.PI]}
              >
                <meshStandardMaterial
                  color={approachingDown ? "#fbbf24" : "#334155"}
                  emissive={approachingDown ? "#f59e0b" : "#000000"}
                  emissiveIntensity={approachingDown ? 1.8 : 0}
                />
              </mesh>
            </group>

            {/* Queue runway carpet extending out in front of the lift doors (+Z) */}
            {showMat && (
              <group position={[0, 0.17, halfWell + 0.92]}>
                <mesh
                  rotation={[-Math.PI / 2, 0, 0]}
                  receiveShadow
                  material={getToonMaterial(
                    waiting >= car.capacity
                      ? "#fecaca"
                      : isExpress
                        ? "#e0f2fe"
                        : isService
                          ? "#cbd5e1"
                          : "#fef3c7",
                  )}
                >
                  <planeGeometry args={[TILE_SIZE * 0.62, 1.55]} />
                </mesh>
                {/* Stanchion lane rails flanking the queue line */}
                {[-TILE_SIZE * 0.31, TILE_SIZE * 0.31].map((rx, idx) => (
                  <mesh
                    key={idx}
                    position={[rx, 0.14, 0]}
                    material={getToonMaterial(accentColor)}
                  >
                    <boxGeometry args={[0.05, 0.22, 1.4]} />
                  </mesh>
                ))}
              </group>
            )}

            {/* Waiting crowd pressure bar above hall lantern */}
            {waiting > 0 && (
              <mesh position={[0, FLOOR_HEIGHT - 0.16, halfWell + 0.08]}>
                <boxGeometry
                  args={[Math.min(wellSize - 0.3, 0.35 + waiting * 0.14), 0.14, 0.1]}
                />
                <meshBasicMaterial
                  color={waiting >= car.capacity ? "#ef4444" : waiting >= 3 ? "#f59e0b" : "#22c55e"}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Tension cable from shaft top to single car — ALWAYS visible */}
      <mesh ref={cableRef} position={[0, baseY + 1, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 1, 6]} />
        <meshBasicMaterial color="#94a3b8" />
      </mesh>

      {/* Strictly ONE Lift Car per Lift Well — ALWAYS visible at its live floor position */}
      <group ref={carGroupRef} position={[0, floorToWorldY(car.currentFloor) + 0.14, 0]}>
          {/* Cabin floor */}
          <mesh position={[0, 0.06, 0]} castShadow material={getToonMaterial("#334155")}>
            <boxGeometry args={[carW, 0.12, carD]} />
          </mesh>

          {/* Cabin back & side walls with crisp comic ink outlines */}
          <mesh
            position={[0, carH / 2, -carD / 2 + 0.06]}
            castShadow
            material={getToonMaterial(cabinColor)}
          >
            <boxGeometry args={[carW, carH, 0.1]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {[-carW / 2 + 0.05, carW / 2 - 0.05].map((sx, idx) => (
            <mesh
              key={idx}
              position={[sx, carH / 2, 0]}
              castShadow
              material={getToonMaterial(cabinColor)}
            >
              <boxGeometry args={[0.09, carH, carD - 0.12]} />
              <Edges color={INK_OUTLINE_COLOR} threshold={15} />
            </mesh>
          ))}

          {/* Service cabin: hazard-amber kick-plate trim on back wall & amber roof rail */}
          {isService && (
            <>
              <HazardStripe
                length={carW - 0.1}
                height={0.16}
                depth={0.03}
                position={[0, 0.24, -carD / 2 + 0.125]}
              />
              <mesh position={[0, carH + 0.02, 0]} material={getToonMaterial(SERVICE_AMBER)}>
                <boxGeometry args={[carW + 0.1, 0.05, carD + 0.1]} />
              </mesh>
            </>
          )}

          {/* Illuminated cabin ceiling */}
          <mesh
            position={[0, carH - 0.07, 0]}
            castShadow
            material={getToonMaterial("#1e293b")}
          >
            <boxGeometry args={[carW + 0.06, 0.14, carD + 0.06]} />
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          <mesh position={[0, carH - 0.16, 0]}>
            <boxGeometry args={[carW - 0.35, 0.06, carD - 0.35]} />
            <meshStandardMaterial
              color="#fef9c3"
              emissive="#fde047"
              emissiveIntensity={0.85}
            />
          </mesh>

          {/* Sliding glass front doors (+Z) */}
          <mesh ref={leftDoorRef} position={[-carW * 0.23, carH / 2, carD / 2 - 0.04]}>
            <boxGeometry args={[carW * 0.45, carH - 0.22, 0.07]} />
            <meshStandardMaterial
              color={CARTOON_PALETTE.glassTint}
              transparent
              opacity={0.62}
              metalness={0.1}
              roughness={0.2}
            />
          </mesh>
          <mesh ref={rightDoorRef} position={[carW * 0.23, carH / 2, carD / 2 - 0.04]}>
            <boxGeometry args={[carW * 0.45, carH - 0.22, 0.07]} />
            <meshStandardMaterial
              color={CARTOON_PALETTE.glassTint}
              transparent
              opacity={0.62}
              metalness={0.1}
              roughness={0.2}
            />
          </mesh>

          {/* Capacity pips along cabin roof front */}
          {Array.from({ length: capPips }).map((_, i) => {
            const px = ((i - (capPips - 1) / 2) / Math.max(1, capPips)) * (carW - 0.28);
            const lit = i < filledPips;
            return (
              <mesh key={i} position={[px, carH + 0.08, carD / 2 - 0.04]}>
                <boxGeometry args={[0.13, 0.13, 0.13]} />
                <meshBasicMaterial
                  color={
                    car.isFull
                      ? "#ef4444"
                      : lit
                        ? "#22c55e"
                        : "#475569"
                  }
                />
              </mesh>
            );
          })}

          {/* Bright coral-red FULL beacon & billboard when cabin is at capacity */}
          {car.isFull && (
            <group position={[0, carH + 0.36, 0]}>
              <mesh>
                <boxGeometry args={[carW * 0.85, 0.14, carD * 0.85]} />
                <meshBasicMaterial
                  ref={fullGlowRef}
                  color="#ef4444"
                  transparent
                  opacity={0.85}
                />
              </mesh>
              {fullBadgeTex && (
                <sprite position={[0, 0.38, 0]} scale={[1.25, 0.56, 1]}>
                  <spriteMaterial map={fullBadgeTex} transparent depthTest={false} />
                </sprite>
              )}
            </group>
          )}
      </group>

      {/* Pulsing selection highlight */}
      {isSelected && (
        <mesh position={[0, baseY + shaftHeight / 2, 0]}>
          <boxGeometry args={[wellSize + 0.26, shaftHeight + 0.22, wellSize + 0.26]} />
          <meshBasicMaterial
            ref={selectRef}
            color="#38bdf8"
            wireframe
            transparent
            opacity={0.75}
          />
        </mesh>
      )}
    </group>
  );
});

export function LiftModels() {
  const lifts = useGameStore((s) => s.lifts);
  const rooms = useGameStore((s) => s.rooms);
  const people = useGameStore((s) => s.people);
  const selected = useGameStore((s) => s.selected);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);

  const handleSelectLift = useCallback(
    (id: string) => setSelected({ kind: "lift", id }),
    [setSelected],
  );
  const handleDemolishLift = useCallback(
    (floor: number, col: number, row: number) => {
      demolishAt(floor, col, row);
    },
    [demolishAt],
  );

  // Player-built Sky Lobbies (floor > 0) so Express lifts render mats & hall lanterns there
  const skyLobbyFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of rooms) {
      if (r.type === "lobby" && r.floor > 0) {
        set.add(r.floor);
      }
    }
    return set;
  }, [rooms]);

  // Count waiting queues per (shaftId, floor)
  const waitingMap = useMemo(() => {
    const map: Record<string, Record<number, number>> = {};
    for (const p of people) {
      if (p.state === "waiting_lift" && p.waitingShaftId) {
        const f = Math.round(p.floor);
        if (!map[p.waitingShaftId]) map[p.waitingShaftId] = {};
        map[p.waitingShaftId][f] = (map[p.waitingShaftId][f] ?? 0) + 1;
      }
    }
    return map;
  }, [people]);

  return (
    <group>
      {lifts.map((shaft) => (
        <LiftShaftMesh
          key={shaft.id}
          shaft={shaft}
          isSelected={selected?.kind === "lift" && selected.id === shaft.id}
          waitingByFloor={waitingMap[shaft.id] ?? EMPTY_WAITING}
          skyLobbyFloors={skyLobbyFloors}
          activeFloor={activeFloor}
          cutawayEnabled={cutawayEnabled}
          onSelect={handleSelectLift}
          onDemolish={handleDemolishLift}
        />
      ))}
    </group>
  );
}
