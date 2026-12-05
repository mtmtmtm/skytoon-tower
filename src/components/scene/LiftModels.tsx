"use client";

import React, { useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  LIFT_DEFS,
  TILE_WIDTH,
  TOWER_DEPTH,
  colToWorldX,
  floorToWorldY,
  isExpressStopFloor,
} from "@/game/constants";
import type { BuildTool, LiftCar, LiftShaft } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getCongestionColor, getToonGradientMap } from "./CartoonMaterials";

const HALF_D = TOWER_DEPTH / 2;
const CABIN_W = TILE_WIDTH * 0.78;
const CABIN_H = FLOOR_HEIGHT * 0.82;
const CABIN_D = TOWER_DEPTH * 0.62;

function LiftSelectionFrame({
  height,
  bottomY,
}: {
  height: number;
  bottomY: number;
}) {
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.opacity = 0.65 + 0.35 * Math.sin(clock.getElapsedTime() * 5.2);
    }
  });

  const bar = 0.09;
  const hw = TILE_WIDTH / 2 + 0.05;
  const frontZ = HALF_D + 0.09;
  const midY = bottomY + height / 2;

  return (
    <group>
      <mesh position={[-hw, midY, frontZ]}>
        <boxGeometry args={[bar, height + bar, bar]} />
        <meshBasicMaterial ref={matRef} color="#38bdf8" transparent opacity={0.95} />
      </mesh>
      <mesh position={[hw, midY, frontZ]}>
        <boxGeometry args={[bar, height + bar, bar]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} />
      </mesh>
      <mesh position={[0, bottomY, frontZ]}>
        <boxGeometry args={[TILE_WIDTH + bar * 2, bar, bar]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} />
      </mesh>
      <mesh position={[0, bottomY + height, frontZ]}>
        <boxGeometry args={[TILE_WIDTH + bar * 2, bar, bar]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} />
      </mesh>
    </group>
  );
}

interface LiftCabinVisualProps {
  shaftId: string;
  car: LiftCar;
  accentColor: string;
  shaftTopY: number;
  toonMap: THREE.DataTexture;
}

function LiftCabinVisual({
  shaftId,
  car,
  accentColor,
  shaftTopY,
  toonMap,
}: LiftCabinVisualProps) {
  const cabinGroupRef = useRef<THREE.Group | null>(null);
  const leftDoorRef = useRef<THREE.Mesh | null>(null);
  const rightDoorRef = useRef<THREE.Mesh | null>(null);
  const cableMeshRef = useRef<THREE.Mesh | null>(null);

  const smoothYRef = useRef(floorToWorldY(car.currentFloor));
  const doorOpenRef = useRef(car.doorTimer > 0 ? 1 : 0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const liveShaft = useGameStore
      .getState()
      .lifts.find((l) => l.id === shaftId);
    const liveCar = liveShaft?.cars.find((c) => c.id === car.id) ?? car;

    const targetY = floorToWorldY(liveCar.currentFloor);
    // Smooth responsive glide between store ticks
    smoothYRef.current += (targetY - smoothYRef.current) * Math.min(1, dt * 22);

    if (cabinGroupRef.current) {
      cabinGroupRef.current.position.y = smoothYRef.current + 0.12;
    }

    // Smooth sliding doors
    const targetOpen = liveCar.doorTimer > 0 ? 1 : 0;
    doorOpenRef.current += (targetOpen - doorOpenRef.current) * Math.min(1, dt * 12);
    const slideOffset = doorOpenRef.current * (CABIN_W * 0.28);
    if (leftDoorRef.current) {
      leftDoorRef.current.position.x = -CABIN_W * 0.22 - slideOffset;
    }
    if (rightDoorRef.current) {
      rightDoorRef.current.position.x = CABIN_W * 0.22 + slideOffset;
    }

    // Stretch tension cable dynamically from shaft top motor down to cabin roof
    if (cableMeshRef.current) {
      const cabinTopY = smoothYRef.current + 0.12 + CABIN_H;
      const cableLen = Math.max(0.1, shaftTopY - cabinTopY);
      cableMeshRef.current.position.y = cabinTopY + cableLen / 2;
      cableMeshRef.current.scale.set(1, cableLen, 1);
    }
  });

  const fillRatio = car.capacity > 0 ? car.passengerIds.length / car.capacity : 0;
  const pipCount = 4;
  const litPips = Math.min(pipCount, Math.ceil(fillRatio * pipCount));
  const pipColor =
    fillRatio >= 0.85 ? "#ef4444" : fillRatio >= 0.5 ? "#f59e0b" : "#22c55e";

  return (
    <group>
      {/* Dynamic tension cable */}
      <mesh ref={cableMeshRef} position={[0, shaftTopY - 1, -0.15]}>
        <cylinderGeometry args={[0.032, 0.032, 1, 6]} />
        <meshToonMaterial color="#334155" gradientMap={toonMap} />
      </mesh>

      {/* Cabin Assembly */}
      <group
        ref={cabinGroupRef}
        position={[0, floorToWorldY(car.currentFloor) + 0.12, 0.05]}
      >
        {/* Cabin floor */}
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[CABIN_W, 0.12, CABIN_D]} />
          <meshToonMaterial color="#475569" gradientMap={toonMap} />
        </mesh>
        {/* Cabin roof */}
        <mesh position={[0, CABIN_H - 0.08, 0]} castShadow>
          <boxGeometry args={[CABIN_W + 0.06, 0.16, CABIN_D + 0.06]} />
          <meshToonMaterial color={accentColor} gradientMap={toonMap} />
        </mesh>
        {/* Cozy illuminated cabin back panel */}
        <mesh position={[0, CABIN_H / 2, -CABIN_D / 2 + 0.05]}>
          <boxGeometry args={[CABIN_W, CABIN_H - 0.14, 0.1]} />
          <meshToonMaterial color="#fef9c3" gradientMap={toonMap} />
        </mesh>
        {/* Side cabin walls */}
        <mesh position={[-CABIN_W / 2 + 0.05, CABIN_H / 2, 0]}>
          <boxGeometry args={[0.09, CABIN_H - 0.14, CABIN_D]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
        <mesh position={[CABIN_W / 2 - 0.05, CABIN_H / 2, 0]}>
          <boxGeometry args={[0.09, CABIN_H - 0.14, CABIN_D]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>

        {/* Warm interior ceiling light strip */}
        <mesh position={[0, CABIN_H - 0.18, 0]}>
          <boxGeometry args={[CABIN_W * 0.72, 0.05, CABIN_D * 0.55]} />
          <meshStandardMaterial
            color="#fffbeb"
            emissive="#fde047"
            emissiveIntensity={1.6}
          />
        </mesh>

        {/* Animated sliding left & right front glass doors */}
        <mesh
          ref={leftDoorRef}
          position={[-CABIN_W * 0.22, CABIN_H * 0.48, CABIN_D / 2 - 0.04]}
        >
          <boxGeometry args={[CABIN_W * 0.42, CABIN_H * 0.74, 0.06]} />
          <meshStandardMaterial
            color="#bae6fd"
            transparent
            opacity={0.55}
            roughness={0.15}
          />
        </mesh>
        <mesh
          ref={rightDoorRef}
          position={[CABIN_W * 0.22, CABIN_H * 0.48, CABIN_D / 2 - 0.04]}
        >
          <boxGeometry args={[CABIN_W * 0.42, CABIN_H * 0.74, 0.06]} />
          <meshStandardMaterial
            color="#bae6fd"
            transparent
            opacity={0.55}
            roughness={0.15}
          />
        </mesh>

        {/* Capacity indicator pips on front header */}
        {Array.from({ length: pipCount }).map((_, idx) => {
          const isLit = idx < litPips;
          const px = -0.36 + idx * 0.24;
          return (
            <mesh key={`pip-${idx}`} position={[px, CABIN_H - 0.08, CABIN_D / 2 + 0.05]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial
                color={isLit ? pipColor : "#334155"}
                emissive={isLit ? pipColor : "#000000"}
                emissiveIntensity={isLit ? 1.5 : 0}
              />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

interface SingleShaftProps {
  shaft: LiftShaft;
  isSelected: boolean;
  activeTool: BuildTool;
  queueByFloor: Record<number, number>;
  toonMap: THREE.DataTexture;
  onSelect: (shaftId: string) => void;
  onDemolish: (floor: number, col: number) => void;
}

const SingleShaft = React.memo(function SingleShaft({
  shaft,
  isSelected,
  activeTool,
  queueByFloor,
  toonMap,
  onSelect,
  onDemolish,
}: SingleShaftProps) {
  const pulleyRef = useRef<THREE.Mesh | null>(null);
  const def = LIFT_DEFS[shaft.type];
  const x = colToWorldX(shaft.col);
  const bottomY = floorToWorldY(shaft.minFloor);
  const floorCount = shaft.maxFloor - shaft.minFloor + 1;
  const totalH = floorCount * FLOOR_HEIGHT;
  const topY = bottomY + totalH;
  const isExpress = shaft.type === "express";

  // Gently spin the penthouse pulley when any car in this shaft is moving
  useFrame((_, delta) => {
    if (!pulleyRef.current) return;
    const liveShaft = useGameStore
      .getState()
      .lifts.find((l) => l.id === shaft.id);
    const moving = liveShaft?.cars.some((c) => c.state === "moving");
    if (moving) {
      pulleyRef.current.rotation.z -= delta * (isExpress ? 7.5 : 4.2);
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    if (activeTool === "select") {
      e.stopPropagation();
      onSelect(shaft.id);
    } else if (activeTool === "demolish") {
      e.stopPropagation();
      const clickedFloor = Math.max(
        shaft.minFloor,
        Math.min(shaft.maxFloor, Math.floor(e.point.y / FLOOR_HEIGHT)),
      );
      onDemolish(clickedFloor, shaft.col);
    }
  };

  const floors = useMemo(() => {
    const arr: number[] = [];
    for (let f = shaft.minFloor; f <= shaft.maxFloor; f++) arr.push(f);
    return arr;
  }, [shaft.minFloor, shaft.maxFloor]);

  return (
    <group position={[x, 0, 0]} onClick={handleClick}>
      {/* === OPEN FRONT CUTAWAY SHAFT FRAME === */}
      {/* Back structural shaft wall */}
      <mesh position={[0, bottomY + totalH / 2, -HALF_D + 0.14]} receiveShadow>
        <boxGeometry args={[TILE_WIDTH - 0.08, totalH, 0.14]} />
        <meshToonMaterial
          color={isExpress ? "#1e3a5f" : "#334155"}
          gradientMap={toonMap}
        />
      </mesh>

      {/* Twin vertical metallic guide rails */}
      {[-0.45, 0.45].map((rx, idx) => (
        <mesh key={`rail-${idx}`} position={[rx, bottomY + totalH / 2, -HALF_D + 0.28]}>
          <boxGeometry args={[0.08, totalH, 0.08]} />
          <meshToonMaterial color="#cbd5e1" gradientMap={toonMap} />
        </mesh>
      ))}

      {/* 4 vertical corner framing pillars */}
      {[
        [-TILE_WIDTH / 2 + 0.06, -HALF_D + 0.12],
        [TILE_WIDTH / 2 - 0.06, -HALF_D + 0.12],
        [-TILE_WIDTH / 2 + 0.06, HALF_D - 0.08],
        [TILE_WIDTH / 2 - 0.06, HALF_D - 0.08],
      ].map(([px, pz], idx) => (
        <mesh key={`pillar-${idx}`} position={[px, bottomY + totalH / 2, pz]} castShadow>
          <boxGeometry args={[0.12, totalH, 0.12]} />
          <meshToonMaterial color={def.color} gradientMap={toonMap} />
        </mesh>
      ))}

      {/* Subtle translucent side glass strips (front stays wide open for dollhouse visibility) */}
      <mesh position={[-TILE_WIDTH / 2 + 0.04, bottomY + totalH / 2, 0]}>
        <boxGeometry args={[0.04, totalH, TOWER_DEPTH - 0.3]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.18} />
      </mesh>
      <mesh position={[TILE_WIDTH / 2 - 0.04, bottomY + totalH / 2, 0]}>
        <boxGeometry args={[0.04, totalH, TOWER_DEPTH - 0.3]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.18} />
      </mesh>

      {/* Floor crossbars, express stop highlights & waiting queue indicator pills */}
      {floors.map((f) => {
        const fy = floorToWorldY(f);
        const isStop = !isExpress || isExpressStopFloor(shaft, f);
        const waiting = queueByFloor[f] ?? 0;
        const queueColor = getCongestionColor(Math.min(1, waiting / 7));

        return (
          <group key={`sfloor-${f}`} position={[0, fy, 0]}>
            {/* Floor landing threshold bar */}
            <mesh position={[0, 0.06, HALF_D - 0.05]}>
              <boxGeometry args={[TILE_WIDTH - 0.16, 0.1, 0.12]} />
              <meshToonMaterial
                color={isStop ? def.color : "#475569"}
                gradientMap={toonMap}
              />
            </mesh>
            {/* Glowing stop indicator light for Express stops */}
            {isExpress && isStop && (
              <mesh position={[0, FLOOR_HEIGHT - 0.14, HALF_D + 0.02]}>
                <boxGeometry args={[0.72, 0.1, 0.06]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#38bdf8"
                  emissiveIntensity={1.25}
                />
              </mesh>
            )}
            {/* Waiting queue indicator pill when commuters are waiting at this floor */}
            {waiting > 0 && (
              <mesh position={[0, FLOOR_HEIGHT - 0.24, HALF_D + 0.12]}>
                <boxGeometry args={[Math.min(1.5, 0.36 + waiting * 0.16), 0.18, 0.1]} />
                <meshStandardMaterial
                  color={queueColor}
                  emissive={queueColor}
                  emissiveIntensity={1.1}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Shaft bottom pit bumper */}
      <mesh position={[0, bottomY + 0.08, 0]}>
        <boxGeometry args={[TILE_WIDTH - 0.1, 0.16, TOWER_DEPTH - 0.1]} />
        <meshToonMaterial color="#475569" gradientMap={toonMap} />
      </mesh>

      {/* === TOP MOTOR PENTHOUSE CAP === */}
      <group position={[0, topY, 0]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[TILE_WIDTH + 0.14, 0.84, TOWER_DEPTH * 0.78]} />
          <meshToonMaterial color={def.color} gradientMap={toonMap} />
        </mesh>
        {/* Penthouse roof trim */}
        <mesh position={[0, 0.88, 0]} castShadow>
          <boxGeometry args={[TILE_WIDTH + 0.28, 0.14, TOWER_DEPTH * 0.84]} />
          <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
        </mesh>
        {/* Cute rotating mechanical pulley wheel visible in front window */}
        <mesh position={[0, 0.42, TOWER_DEPTH * 0.39 + 0.02]}>
          <boxGeometry args={[0.92, 0.52, 0.06]} />
          <meshToonMaterial color="#1e293b" gradientMap={toonMap} />
        </mesh>
        <mesh
          ref={pulleyRef}
          position={[0, 0.42, TOWER_DEPTH * 0.39 + 0.06]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.2, 0.2, 0.06, 8]} />
          <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* === ELEVATOR CABINS === */}
      {shaft.cars.map((car) => (
        <LiftCabinVisual
          key={car.id}
          shaftId={shaft.id}
          car={car}
          accentColor={def.color}
          shaftTopY={topY}
          toonMap={toonMap}
        />
      ))}

      {/* === SELECTED HIGHLIGHT FRAME === */}
      {isSelected && <LiftSelectionFrame height={totalH} bottomY={bottomY} />}
    </group>
  );
});

export function LiftModels() {
  const lifts = useGameStore((s) => s.lifts);
  const people = useGameStore((s) => s.people);
  const selected = useGameStore((s) => s.selected);
  const activeTool = useGameStore((s) => s.activeTool);
  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);

  const toonMap = useMemo(() => getToonGradientMap(), []);

  // Tally waiting commuters per shaft & floor for crisp queue pills
  const queuesByShaft = useMemo(() => {
    const map: Record<string, Record<number, number>> = {};
    for (const p of people) {
      if (p.state === "waiting_lift" && p.waitingShaftId) {
        const fl = Math.round(p.floor);
        if (!map[p.waitingShaftId]) map[p.waitingShaftId] = {};
        map[p.waitingShaftId][fl] = (map[p.waitingShaftId][fl] ?? 0) + 1;
      }
    }
    return map;
  }, [people]);

  const handleSelect = React.useCallback(
    (shaftId: string) => {
      setSelected({ kind: "lift", id: shaftId });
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
    <group name="tower-lifts">
      {lifts.map((shaft) => (
        <SingleShaft
          key={shaft.id}
          shaft={shaft}
          isSelected={selected?.kind === "lift" && selected.id === shaft.id}
          activeTool={activeTool}
          queueByFloor={queuesByShaft[shaft.id] ?? {}}
          toonMap={toonMap}
          onSelect={handleSelect}
          onDemolish={handleDemolish}
        />
      ))}
    </group>
  );
}
