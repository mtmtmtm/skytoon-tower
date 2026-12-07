"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
  isExpressStopFloor,
  rowToWorldZ,
} from "@/game/constants";
import type { LiftShaft, RoomInstance } from "@/game/types";
import { getQueuePositions } from "@/game/pathfinding";
import { useGameStore } from "@/store/useGameStore";
import { BreakdownAlert3D } from "./RctOperationalFx3D";
import {
  CARTOON_PALETTE,
  INK_OUTLINE_COLOR,
  dirToRotationY,
  getBadgeTexture,
  getToonMaterial,
} from "./CartoonMaterials";

const EMPTY_WAITING: Record<number, number> = {};

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const LANTERN_TRI_GEOM = new THREE.ConeGeometry(0.07, 0.12, 3);
const HAZARD_BLOCK_GEOM = new THREE.BoxGeometry(1, 1, 1);
const CABLE_GEOM = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
const SHEAVE_GEOM = new THREE.CylinderGeometry(0.26, 0.26, 0.09, 16);
const STANCHION_GEOM = new THREE.CylinderGeometry(0.026, 0.032, 0.2, 8);
const STANCHION_CAP_GEOM = new THREE.SphereGeometry(0.038, 8, 6);
const QUEUE_POST_GEOM = new THREE.CylinderGeometry(0.032, 0.042, 0.78, 8);
const QUEUE_RING_GEOM = new THREE.RingGeometry(0.16, 0.26, 20);
const QUEUE_CHEVRON_GEOM = new THREE.ConeGeometry(0.14, 0.26, 3);

const QUEUE_RIBBON_CALM = new THREE.MeshStandardMaterial({
  color: "#10b981",
  emissive: "#059669",
  emissiveIntensity: 0.45,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
const QUEUE_RIBBON_BUSY = new THREE.MeshStandardMaterial({
  color: "#f59e0b",
  emissive: "#d97706",
  emissiveIntensity: 0.5,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});
const QUEUE_RIBBON_FULL = new THREE.MeshStandardMaterial({
  color: "#ef4444",
  emissive: "#dc2626",
  emissiveIntensity: 0.58,
  transparent: true,
  opacity: 0.68,
  depthWrite: false,
});
const QUEUE_CHEVRON_MAT = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  emissive: "#fef08a",
  emissiveIntensity: 0.7,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});
const QUEUE_HEAD_MAT = new THREE.MeshStandardMaterial({
  color: "#34d399",
  emissive: "#10b981",
  emissiveIntensity: 0.9,
});
const QUEUE_TAIL_MAT = new THREE.MeshStandardMaterial({
  color: "#fb7185",
  emissive: "#e11d48",
  emissiveIntensity: 0.85,
});

const SERVICE_AMBER = "#f59e0b";
const SERVICE_STEEL = "#475569";
const SERVICE_DARK = "#1e293b";
const HAZARD_SEGMENTS = 6;

const ANODIZED = "#0f172a";
const CHAMPAGNE = "#d97706";
const CHAMPAGNE_LIT = "#fbbf24";
const COBALT = "#0284c7";
const SAPPHIRE = "#38bdf8";
const BRUSHED_SILVER = "#cbd5e1";

const GLASS_GOLD = new THREE.MeshStandardMaterial({
  color: "#fde68a",
  transparent: true,
  opacity: 0.2,
  metalness: 0.08,
  roughness: 0.04,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const GLASS_SAPPHIRE = new THREE.MeshStandardMaterial({
  color: "#7dd3fc",
  transparent: true,
  opacity: 0.18,
  metalness: 0.12,
  roughness: 0.04,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const GLASS_STEEL = new THREE.MeshStandardMaterial({
  color: "#cbd5e1",
  transparent: true,
  opacity: 0.26,
  metalness: 0.28,
  roughness: 0.18,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const DOOR_GLASS = new THREE.MeshStandardMaterial({
  color: CARTOON_PALETTE.glassTint,
  transparent: true,
  opacity: 0.4,
  metalness: 0.42,
  roughness: 0.06,
  depthWrite: false,
});
const SKYLIGHT_GLASS = new THREE.MeshStandardMaterial({
  color: "#e0f2fe",
  emissive: "#bae6fd",
  emissiveIntensity: 0.35,
  transparent: true,
  opacity: 0.46,
  metalness: 0.18,
  roughness: 0.04,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const QUEUE_GLASS = new THREE.MeshStandardMaterial({
  color: "#f8fafc",
  transparent: true,
  opacity: 0.32,
  metalness: 0.48,
  roughness: 0.1,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const CEILING_WARM = new THREE.MeshStandardMaterial({
  color: "#fffbeb",
  emissive: "#fde047",
  emissiveIntensity: 1.35,
});
const CEILING_COOL = new THREE.MeshStandardMaterial({
  color: "#e0f2fe",
  emissive: SAPPHIRE,
  emissiveIntensity: 1.2,
});
const CEILING_AMBER = new THREE.MeshStandardMaterial({
  color: "#fef3c7",
  emissive: SERVICE_AMBER,
  emissiveIntensity: 1.05,
});
const INTERIOR_WARM = new THREE.MeshBasicMaterial({
  color: "#fde68a",
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
const INTERIOR_COOL = new THREE.MeshBasicMaterial({
  color: "#bae6fd",
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
});
const INTERIOR_AMBER = new THREE.MeshBasicMaterial({
  color: "#fcd34d",
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
});
const SPEED_RAIL_MAT = new THREE.MeshStandardMaterial({
  color: SAPPHIRE,
  emissive: COBALT,
  emissiveIntensity: 1.85,
  toneMapped: false,
});
const SHEAVE_BRASS = new THREE.MeshStandardMaterial({
  color: CHAMPAGNE,
  emissive: "#b45309",
  emissiveIntensity: 0.22,
  metalness: 0.78,
  roughness: 0.28,
});
const SHEAVE_STEEL = new THREE.MeshStandardMaterial({
  color: "#e2e8f0",
  metalness: 0.84,
  roughness: 0.22,
});
const SPOKE_DARK = new THREE.MeshStandardMaterial({
  color: "#1e293b",
  metalness: 0.6,
  roughness: 0.35,
});
const CABLE_MAT = new THREE.MeshStandardMaterial({
  color: "#94a3b8",
  metalness: 0.7,
  roughness: 0.32,
});
const LANTERN_UP_ON = new THREE.MeshStandardMaterial({
  color: "#4ade80",
  emissive: "#22c55e",
  emissiveIntensity: 2.1,
  toneMapped: false,
});
const LANTERN_DN_ON = new THREE.MeshStandardMaterial({
  color: "#fbbf24",
  emissive: "#f59e0b",
  emissiveIntensity: 2.1,
  toneMapped: false,
});
const LANTERN_OFF = new THREE.MeshStandardMaterial({
  color: "#334155",
  emissive: "#000000",
  emissiveIntensity: 0,
});
const LOAD_TRACK = new THREE.MeshStandardMaterial({
  color: "#1e293b",
  metalness: 0.4,
  roughness: 0.45,
});
const LOAD_GREEN = new THREE.MeshStandardMaterial({
  color: "#4ade80",
  emissive: "#22c55e",
  emissiveIntensity: 1.15,
  toneMapped: false,
});
const LOAD_AMBER = new THREE.MeshStandardMaterial({
  color: "#fbbf24",
  emissive: "#f59e0b",
  emissiveIntensity: 1.1,
  toneMapped: false,
});
const LOAD_RED = new THREE.MeshStandardMaterial({
  color: "#ef4444",
  emissive: "#dc2626",
  emissiveIntensity: 1.2,
  toneMapped: false,
});
const WAIT_GREEN = new THREE.MeshBasicMaterial({ color: "#22c55e" });
const WAIT_AMBER = new THREE.MeshBasicMaterial({ color: "#f59e0b" });
const WAIT_RED = new THREE.MeshBasicMaterial({ color: "#ef4444" });
const SLICE_GOLD = new THREE.MeshStandardMaterial({
  color: CHAMPAGNE_LIT,
  emissive: CHAMPAGNE,
  emissiveIntensity: 0.6,
  transparent: true,
  opacity: 0.72,
});
const SLICE_BLUE = new THREE.MeshStandardMaterial({
  color: SAPPHIRE,
  emissive: COBALT,
  emissiveIntensity: 0.7,
  transparent: true,
  opacity: 0.72,
});
const SLICE_AMBER = new THREE.MeshStandardMaterial({
  color: SERVICE_AMBER,
  emissive: "#d97706",
  emissiveIntensity: 0.55,
  transparent: true,
  opacity: 0.72,
});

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
  const selectMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#7dd3fc", wireframe: true, transparent: true, opacity: 0.75 }),
    [],
  );
  const fullGlowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, opacity: 0.85 }),
    [],
  );
  useEffect(() => () => {
    selectMat.dispose();
    fullGlowMat.dispose();
  }, [selectMat, fullGlowMat]);

  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const pulleyRef = useRef<THREE.Mesh | null>(null);
  const carGroupRef = useRef<THREE.Group | null>(null);
  const leftDoorRef = useRef<THREE.Group | null>(null);
  const rightDoorRef = useRef<THREE.Group | null>(null);
  const cableRef = useRef<THREE.Mesh | null>(null);
  const prevStateRef = useRef<string>(shaft.car.state);
  const prevDirRef = useRef<number>(shaft.car.direction || 1);
  const settleClockRef = useRef<number>(99);

  const isExpress = shaft.type === "express";
  const isService = shaft.type === "service";
  const frameColor = isExpress ? BRUSHED_SILVER : isService ? SERVICE_STEEL : CHAMPAGNE;
  const trimColor = isExpress ? SAPPHIRE : isService ? SERVICE_AMBER : CHAMPAGNE_LIT;
  const frameMat = getToonMaterial(frameColor);
  const trimMat = getToonMaterial(trimColor);
  const darkMat = getToonMaterial(ANODIZED);
  const shaftGlass = isExpress ? GLASS_SAPPHIRE : isService ? GLASS_STEEL : GLASS_GOLD;
  const ceilingMat = isExpress ? CEILING_COOL : isService ? CEILING_AMBER : CEILING_WARM;
  const interiorMat = isExpress ? INTERIOR_COOL : isService ? INTERIOR_AMBER : INTERIOR_WARM;
  const sheaveMat = isExpress || isService ? SHEAVE_STEEL : SHEAVE_BRASS;
  const sliceMat = isExpress ? SLICE_BLUE : isService ? SLICE_AMBER : SLICE_GOLD;
  const cabinColor = isService ? SERVICE_STEEL : isExpress ? "#334155" : "#92400e";
  const cabinMat = getToonMaterial(cabinColor);

  const shaftX = colToWorldX(shaft.col);
  const shaftZ = rowToWorldZ(shaft.row);
  const doorRotY = dirToRotationY(shaft.doorFacing);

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
  const midY = baseY + shaftHeight / 2;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);
    const car = shaft.car;

    if (car.state === "moving" && car.direction !== 0) {
      prevDirRef.current = car.direction;
    }
    if (prevStateRef.current === "moving" && car.state === "doors_open") {
      settleClockRef.current = 0;
    }
    prevStateRef.current = car.state;
    settleClockRef.current = Math.min(2, settleClockRef.current + dt);

    if (pulleyRef.current && !shaft.brokenDown) {
      const vel = car.velocity ?? (car.state === "moving" ? (car.direction || 1) * shaft.speedFloorsPerSec : 0);
      if (Math.abs(vel) > 0.01) {
        pulleyRef.current.rotation.z -= dt * vel * 2.6;
      }
    }
    if (isSelected) {
      selectMat.opacity = 0.45 + Math.sin(t * 5.5) * 0.28;
    }
    if (car.isFull) {
      fullGlowMat.opacity = 0.72 + Math.sin(t * 8) * 0.25;
    }

    const settleT = settleClockRef.current;
    const settleOffset =
      settleT < 0.45
        ? Math.sin(settleT * 19) * Math.exp(-settleT * 9.5) * 0.055 * prevDirRef.current
        : 0;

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
  const load = car.passengerIds.length / Math.max(1, car.capacity);
  const loadMat = car.isFull ? LOAD_RED : load >= 0.65 ? LOAD_AMBER : LOAD_GREEN;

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

  const trackW = carW * 0.72;
  const fillW = trackW * load;
  const post: [number, number][] = [
    [-halfWell + 0.07, -halfWell + 0.07],
    [halfWell - 0.07, -halfWell + 0.07],
    [-halfWell + 0.07, halfWell - 0.07],
    [halfWell - 0.07, halfWell - 0.07],
  ];

  return (
    <group
      position={[shaftX, 0, shaftZ]}
      rotation={[0, doorRotY, 0]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {post.map(([px, pz], idx) => (
        <mesh
          key={idx}
          geometry={UNIT_BOX}
          position={[px, midY, pz]}
          scale={[0.09, shaftHeight, 0.09]}
          material={frameMat}
        />
      ))}
      {post.map(([px, pz], idx) => (
        <mesh
          key={`cap-${idx}`}
          geometry={UNIT_BOX}
          position={[px, midY, pz]}
          scale={[0.045, shaftHeight, 0.045]}
          material={trimMat}
        />
      ))}

      {isExpress &&
        [-1, 1].map((side) => (
          <mesh
            key={`rail-${side}`}
            geometry={UNIT_BOX}
            position={[side * (halfWell - 0.12), midY, halfWell - 0.08]}
            scale={[0.04, shaftHeight * 0.985, 0.035]}
            material={SPEED_RAIL_MAT}
          />
        ))}

      {isService ? (
        <mesh
          geometry={UNIT_BOX}
          position={[0, midY, -halfWell + 0.05]}
          scale={[wellSize, shaftHeight, 0.08]}
          material={getToonMaterial("#334155")}
        />
      ) : (
        <mesh
          geometry={UNIT_BOX}
          position={[0, midY, -halfWell + 0.04]}
          scale={[wellSize - 0.16, shaftHeight - 0.08, 0.04]}
          material={shaftGlass}
        />
      )}

      {[-halfWell + 0.04, halfWell - 0.04].map((sx, idx) => (
        <group key={`side-${idx}`}>
          <mesh
            geometry={UNIT_BOX}
            position={[sx, midY, 0]}
            scale={[0.035, shaftHeight - 0.06, wellSize - 0.22]}
            material={shaftGlass}
          />
          <mesh
            geometry={UNIT_BOX}
            position={[sx, midY, 0]}
            scale={[0.05, 0.035, wellSize - 0.18]}
            material={trimMat}
          />
        </group>
      ))}

      <mesh
        geometry={UNIT_BOX}
        position={[0, baseY + 0.05, 0]}
        scale={[wellSize, 0.1, wellSize]}
        material={darkMat}
      />
      <mesh
        geometry={UNIT_BOX}
        position={[0, baseY + 0.11, 0]}
        scale={[wellSize - 0.28, 0.025, wellSize - 0.28]}
        material={trimMat}
      />

      <group position={[0, topY, 0]}>
        <mesh geometry={UNIT_BOX} position={[0, 0.05, 0]} scale={[wellSize + 0.18, 0.1, wellSize + 0.18]} material={frameMat}>
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        {post.map(([px, pz], idx) => (
          <mesh
            key={`ph-${idx}`}
            geometry={UNIT_BOX}
            position={[px, 0.36, pz]}
            scale={[0.07, 0.52, 0.07]}
            material={frameMat}
          />
        ))}
        <mesh
          geometry={UNIT_BOX}
          position={[0, 0.34, 0]}
          scale={[wellSize - 0.22, 0.46, wellSize - 0.22]}
          material={shaftGlass}
        />
        <mesh
          geometry={UNIT_BOX}
          position={[0, 0.6, 0]}
          scale={[wellSize + 0.06, 0.045, wellSize + 0.06]}
          material={darkMat}
        />
        <mesh
          geometry={UNIT_BOX}
          position={[0, 0.66, 0]}
          scale={[wellSize - 0.34, 0.035, wellSize - 0.34]}
          material={SKYLIGHT_GLASS}
        />
        <mesh
          ref={pulleyRef}
          geometry={SHEAVE_GEOM}
          material={sheaveMat}
          position={[0, 0.34, 0.02]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          {[0, Math.PI / 2].map((rot) => (
            <mesh
              key={rot}
              geometry={UNIT_BOX}
              material={SPOKE_DARK}
              rotation={[0, rot, 0]}
              scale={[0.4, 0.028, 0.04]}
            />
          ))}
        </mesh>
        <mesh
          geometry={UNIT_BOX}
          position={[wellSize * 0.28, 0.3, -0.08]}
          scale={[0.22, 0.18, 0.2]}
          material={darkMat}
        />
        {isService && (
          <>
            <HazardStripe
              length={wellSize + 0.16}
              height={0.1}
              depth={0.035}
              position={[0, 0.12, (wellSize + 0.12) / 2 + 0.02]}
            />
            {svcBadgeTex && (
              <sprite position={[0, 0.92, 0]} scale={[1.1, 0.5, 1]}>
                <spriteMaterial map={svcBadgeTex} transparent depthTest={false} />
              </sprite>
            )}
          </>
        )}
      </group>

      {shaft.brokenDown && (
        <BreakdownAlert3D y={topY + 0.65} phase={shaft.col * 0.7 + shaft.row * 0.5} />
      )}

      {activeIntersectsShaft && (
        <mesh geometry={UNIT_BOX} position={[0, floorToWorldY(activeFloor) + 0.08, 0]} scale={[wellSize + 0.12, 0.05, wellSize + 0.12]} material={sliceMat} />
      )}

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

        const queueMat = getToonMaterial(
          waiting >= car.capacity ? "#fecaca" : isExpress ? "#e0f2fe" : isService ? "#e2e8f0" : "#fef3c7",
        );
        const waitMat = waiting >= car.capacity ? WAIT_RED : waiting >= 3 ? WAIT_AMBER : WAIT_GREEN;

        return (
          <group key={f} position={[0, fy, 0]}>
            <mesh
              geometry={UNIT_BOX}
              position={[0, 0.07, halfWell - 0.05]}
              scale={[wellSize - 0.18, 0.07, 0.14]}
              material={trimMat}
            />
            <mesh
              geometry={UNIT_BOX}
              position={[0, FLOOR_HEIGHT - 0.08, halfWell - 0.04]}
              scale={[wellSize - 0.04, 0.07, 0.08]}
              material={isService ? getToonMaterial(SERVICE_STEEL) : frameMat}
            />
            {isService && (
              <HazardStripe
                length={wellSize - 0.12}
                height={0.07}
                depth={0.028}
                position={[0, FLOOR_HEIGHT - 0.08, halfWell + 0.02]}
              />
            )}

            <group position={[0, FLOOR_HEIGHT - 0.26, halfWell + 0.015]}>
              <mesh geometry={UNIT_BOX} scale={[0.7, 0.16, 0.04]} material={darkMat} />
              <mesh
                geometry={LANTERN_TRI_GEOM}
                position={[-0.15, 0.01, 0.018]}
                material={approachingUp ? LANTERN_UP_ON : LANTERN_OFF}
              />
              <mesh
                geometry={LANTERN_TRI_GEOM}
                position={[0.15, -0.01, 0.018]}
                rotation={[0, 0, Math.PI]}
                material={approachingDown ? LANTERN_DN_ON : LANTERN_OFF}
              />
            </group>

            {showMat && (
              <group position={[0, 0.02, halfWell + 0.88]}>
                <mesh
                  geometry={UNIT_PLANE}
                  rotation={[-Math.PI / 2, 0, 0]}
                  scale={[TILE_SIZE * 0.56, 1.42, 1]}
                  material={queueMat}
                />
                {[-1, 1].map((side) => (
                  <group key={side} position={[side * TILE_SIZE * 0.28, 0, 0]}>
                    {[-0.58, 0.58].map((z) => (
                      <group key={z} position={[0, 0.1, z]}>
                        <mesh geometry={STANCHION_GEOM} material={darkMat} />
                        <mesh geometry={STANCHION_CAP_GEOM} position={[0, 0.11, 0]} material={trimMat} />
                      </group>
                    ))}
                    <mesh
                      geometry={UNIT_BOX}
                      position={[0, 0.16, 0]}
                      scale={[0.018, 0.14, 1.16]}
                      material={QUEUE_GLASS}
                    />
                  </group>
                ))}
              </group>
            )}

            {waiting > 0 && (
              <mesh
                geometry={UNIT_BOX}
                position={[0, FLOOR_HEIGHT - 0.12, halfWell + 0.06]}
                scale={[Math.min(wellSize - 0.36, 0.32 + waiting * 0.12), 0.07, 0.045]}
                material={waitMat}
              />
            )}
          </group>
        );
      })}

      <mesh ref={cableRef} geometry={CABLE_GEOM} material={CABLE_MAT} position={[0, baseY + 1, 0]} />

      <group ref={carGroupRef} position={[0, floorToWorldY(car.currentFloor) + 0.14, 0]}>
        <mesh geometry={UNIT_BOX} position={[0, 0.05, 0]} scale={[carW, 0.1, carD]} material={darkMat} />
        <mesh geometry={UNIT_BOX} position={[0, 0.11, 0]} scale={[carW - 0.18, 0.02, carD - 0.18]} material={trimMat} />

        <mesh
          geometry={UNIT_BOX}
          position={[0, carH / 2, -carD / 2 + 0.05]}
          scale={[carW, carH, 0.07]}
          material={cabinMat}
        >
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh
          geometry={UNIT_PLANE}
          position={[0, carH * 0.55, -carD / 2 + 0.1]}
          scale={[carW * 0.72, carH * 0.5, 1]}
          material={interiorMat}
        />

        {[-1, 1].map((side) => (
          <group key={`cab-${side}`}>
            <mesh
              geometry={UNIT_BOX}
              position={[side * (carW / 2 - 0.035), carH / 2, 0]}
              scale={[0.05, carH, carD - 0.1]}
              material={frameMat}
            />
            <mesh
              geometry={UNIT_BOX}
              position={[side * (carW / 2 - 0.02), carH / 2, 0]}
              scale={[0.02, carH - 0.28, carD - 0.36]}
              material={shaftGlass}
            />
          </group>
        ))}

        {isService && (
          <>
            <HazardStripe
              length={carW - 0.12}
              height={0.1}
              depth={0.025}
              position={[0, 0.22, -carD / 2 + 0.1]}
            />
            <mesh geometry={UNIT_BOX} position={[0, carH + 0.02, 0]} scale={[carW + 0.06, 0.035, carD + 0.06]} material={trimMat} />
          </>
        )}

        <mesh
          geometry={UNIT_BOX}
          position={[0, carH - 0.05, 0]}
          scale={[carW + 0.04, 0.08, carD + 0.04]}
          material={darkMat}
        >
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        <mesh
          geometry={UNIT_BOX}
          position={[0, carH - 0.1, 0]}
          scale={[carW * 0.62, 0.035, carD * 0.42]}
          material={ceilingMat}
        />

        <group ref={leftDoorRef} position={[-carW * 0.23, carH / 2, carD / 2 - 0.02]}>
          <mesh geometry={UNIT_BOX} scale={[carW * 0.44, carH - 0.26, 0.04]} material={DOOR_GLASS} />
          <mesh geometry={UNIT_BOX} position={[-carW * 0.2, 0, 0]} scale={[0.028, carH - 0.22, 0.06]} material={trimMat} />
          <mesh geometry={UNIT_BOX} position={[carW * 0.2, 0, 0]} scale={[0.022, carH - 0.22, 0.055]} material={trimMat} />
          <mesh geometry={UNIT_BOX} position={[0, (carH - 0.26) / 2 - 0.01, 0]} scale={[carW * 0.44, 0.028, 0.055]} material={trimMat} />
        </group>
        <group ref={rightDoorRef} position={[carW * 0.23, carH / 2, carD / 2 - 0.02]}>
          <mesh geometry={UNIT_BOX} scale={[carW * 0.44, carH - 0.26, 0.04]} material={DOOR_GLASS} />
          <mesh geometry={UNIT_BOX} position={[carW * 0.2, 0, 0]} scale={[0.028, carH - 0.22, 0.06]} material={trimMat} />
          <mesh geometry={UNIT_BOX} position={[-carW * 0.2, 0, 0]} scale={[0.022, carH - 0.22, 0.055]} material={trimMat} />
          <mesh geometry={UNIT_BOX} position={[0, (carH - 0.26) / 2 - 0.01, 0]} scale={[carW * 0.44, 0.028, 0.055]} material={trimMat} />
        </group>

        <mesh
          geometry={UNIT_BOX}
          position={[0, carH + 0.08, carD / 2 + 0.01]}
          scale={[trackW, 0.05, 0.04]}
          material={LOAD_TRACK}
        />
        {fillW > 0.02 && (
          <mesh
            geometry={UNIT_BOX}
            position={[-trackW / 2 + fillW / 2, carH + 0.08, carD / 2 + 0.03]}
            scale={[fillW, 0.034, 0.045]}
            material={loadMat}
          />
        )}

        {car.isFull && (
          <group position={[0, carH + 0.28, 0]}>
            <mesh geometry={UNIT_BOX} scale={[carW * 0.78, 0.08, carD * 0.7]} material={fullGlowMat} />
            {fullBadgeTex && (
              <sprite position={[0, 0.32, 0]} scale={[1.25, 0.56, 1]}>
                <spriteMaterial map={fullBadgeTex} transparent depthTest={false} />
              </sprite>
            )}
          </group>
        )}
      </group>

      {isSelected && (
        <mesh
          geometry={UNIT_BOX}
          position={[0, midY, 0]}
          scale={[wellSize + 0.22, shaftHeight + 0.16, wellSize + 0.22]}
          material={selectMat}
        />
      )}
    </group>
  );
});

interface QueueLineVisual {
  key: string;
  floor: number;
  count: number;
  capacity: number;
  segments: Array<{ x: number; z: number; len: number; yaw: number }>;
  chevrons: Array<{ x: number; z: number; yaw: number }>;
  head: { x: number; z: number; yaw: number };
  tail: { x: number; z: number; yaw: number };
  showLabels: boolean;
}

const ActiveQueueLines3D = React.memo(function ActiveQueueLines3D({
  lifts,
  rooms,
  waitingMap,
  activeFloor,
  cutawayEnabled,
  language,
}: {
  lifts: LiftShaft[];
  rooms: RoomInstance[];
  waitingMap: Record<string, Record<number, number>>;
  activeFloor: number;
  cutawayEnabled: boolean;
  language: "en" | "zh";
}) {
  const postDarkMat = useMemo(() => getToonMaterial(ANODIZED), []);

  const queues = useMemo<QueueLineVisual[]>(() => {
    const out: QueueLineVisual[] = [];
    for (const shaft of lifts) {
      const byFloor = waitingMap[shaft.id];
      if (!byFloor) continue;
      for (const [fStr, count] of Object.entries(byFloor)) {
        if (count <= 0) continue;
        const floor = Number(fStr);
        if (cutawayEnabled && floor > activeFloor) continue;
        const slots = getQueuePositions(shaft, floor, rooms, count);
        if (slots.length === 0) continue;

        const segments: QueueLineVisual["segments"] = [];
        const chevrons: QueueLineVisual["chevrons"] = [];
        for (let i = 0; i < slots.length - 1; i++) {
          const a = slots[i];
          const b = slots[i + 1];
          const ax = colToWorldX(a.centerCol);
          const az = rowToWorldZ(a.centerRow);
          const bx = colToWorldX(b.centerCol);
          const bz = rowToWorldZ(b.centerRow);
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz);
          if (len > 0.02 && len < TILE_SIZE * 1.45) {
            segments.push({
              x: (ax + bx) * 0.5,
              z: (az + bz) * 0.5,
              len: len + 0.14,
              yaw: Math.atan2(dx, dz),
            });
          }
        }
        // Place clean forward-pointing chevrons along the single line (~every 2 people)
        const stride = slots.length > 16 ? 3 : 2;
        for (let i = 0; i < slots.length; i += stride) {
          const s = slots[i];
          chevrons.push({
            x: colToWorldX(s.centerCol),
            z: rowToWorldZ(s.centerRow),
            yaw: s.yaw,
          });
        }

        const first = slots[0];
        const last = slots[slots.length - 1];
        const headX = colToWorldX(first.centerCol);
        const headZ = rowToWorldZ(first.centerRow);
        // Place END stanchion cleanly just behind the last person along the queue tail direction
        const tailX = colToWorldX(last.centerCol) - Math.sin(last.yaw) * 0.42;
        const tailZ = rowToWorldZ(last.centerRow) - Math.cos(last.yaw) * 0.42;

        out.push({
          key: `${shaft.id}:${floor}`,
          floor,
          count,
          capacity: shaft.car.capacity,
          segments,
          chevrons,
          head: { x: headX, z: headZ, yaw: first.yaw },
          tail: { x: tailX, z: tailZ, yaw: last.yaw },
          showLabels: !cutawayEnabled || floor === activeFloor,
        });
      }
    }
    return out;
  }, [lifts, rooms, waitingMap, activeFloor, cutawayEnabled]);

  if (queues.length === 0) return null;

  const frontText = language === "zh" ? "隊頭 ▶" : "FRONT ▶";
  const frontBadgeTex = getBadgeTexture(frontText, "#059669", "#ffffff", "#a7f3d0");

  return (
    <group>
      {queues.map((q) => {
        const fy = floorToWorldY(q.floor);
        const ribbonMat =
          q.count >= q.capacity
            ? QUEUE_RIBBON_FULL
            : q.count >= 4
              ? QUEUE_RIBBON_BUSY
              : QUEUE_RIBBON_CALM;
        const endText =
          language === "zh"
            ? `隊尾 · ${q.count}`
            : `END · ${q.count}`;
        const endBadgeTex = getBadgeTexture(
          endText,
          q.count >= q.capacity ? "#dc2626" : "#e11d48",
          "#ffffff",
          "#fecdd3",
        );
        // Offset FRONT stanchion neatly to the right-side edge of the boarding lane
        const sideX = Math.cos(q.head.yaw) * 0.46;
        const sideZ = -Math.sin(q.head.yaw) * 0.46;

        return (
          <group key={q.key} position={[0, fy, 0]}>
            {/* Continuous floor ribbon tracing the exact single-line shape (straight / L / U / S) */}
            {q.segments.map((seg, idx) => (
              <mesh
                key={`seg-${idx}`}
                geometry={UNIT_BOX}
                position={[seg.x, 0.145, seg.z]}
                rotation={[0, seg.yaw, 0]}
                scale={[0.74, 0.018, seg.len]}
                material={ribbonMat}
                raycast={() => null}
              />
            ))}

            {/* Direction chevrons pointing strictly toward FRONT */}
            {q.chevrons.map((ch, idx) => (
              <group key={`ch-${idx}`} position={[ch.x, 0.165, ch.z]} rotation={[0, ch.yaw, 0]}>
                <mesh
                  geometry={QUEUE_CHEVRON_GEOM}
                  rotation={[Math.PI / 2, 0, 0]}
                  scale={[1, 1, 0.16]}
                  material={QUEUE_CHEVRON_MAT}
                  raycast={() => null}
                />
              </group>
            ))}

            {/* FRONT marker (Head of queue right beside the lift doors) */}
            <group position={[q.head.x, 0, q.head.z]}>
              <mesh
                geometry={UNIT_BOX}
                position={[0, 0.15, 0]}
                rotation={[0, q.head.yaw, 0]}
                scale={[0.88, 0.026, 0.48]}
                material={QUEUE_HEAD_MAT}
                raycast={() => null}
              />
              {/* Front-line threshold bar directly ahead of person #1 */}
              <mesh
                geometry={UNIT_BOX}
                position={[Math.sin(q.head.yaw) * 0.28, 0.175, Math.cos(q.head.yaw) * 0.28]}
                rotation={[0, q.head.yaw, 0]}
                scale={[0.96, 0.036, 0.08]}
                material={QUEUE_CHEVRON_MAT}
                raycast={() => null}
              />
              <group position={[sideX, 0.51, sideZ]}>
                <mesh geometry={QUEUE_POST_GEOM} material={postDarkMat} raycast={() => null} />
                <mesh
                  geometry={STANCHION_CAP_GEOM}
                  position={[0, 0.41, 0]}
                  scale={[1.45, 1.45, 1.45]}
                  material={QUEUE_HEAD_MAT}
                  raycast={() => null}
                />
              </group>
              {q.showLabels && frontBadgeTex && (
                <sprite position={[sideX, 1.42, sideZ]} scale={[1.18, 0.52, 1]}>
                  <spriteMaterial map={frontBadgeTex} transparent depthTest={false} />
                </sprite>
              )}
            </group>

            {/* END marker (Tail stanchion + glowing floor ring behind the last waiter in line) */}
            <group position={[q.tail.x, 0, q.tail.z]}>
              <mesh
                geometry={QUEUE_RING_GEOM}
                position={[0, 0.158, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={QUEUE_TAIL_MAT}
                raycast={() => null}
              />
              <group position={[0, 0.51, 0]}>
                <mesh geometry={QUEUE_POST_GEOM} material={postDarkMat} raycast={() => null} />
                <mesh
                  geometry={STANCHION_CAP_GEOM}
                  position={[0, 0.41, 0]}
                  scale={[1.55, 1.55, 1.55]}
                  material={QUEUE_TAIL_MAT}
                  raycast={() => null}
                />
              </group>
              {q.showLabels && endBadgeTex && (
                <sprite position={[0, 1.62, 0]} scale={[1.22, 0.54, 1]}>
                  <spriteMaterial map={endBadgeTex} transparent depthTest={false} />
                </sprite>
              )}
            </group>
          </group>
        );
      })}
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
  const language = useGameStore((s) => s.language);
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

  const skyLobbyFloors = useMemo(() => {
    const set = new Set<number>();
    for (const r of rooms) {
      if (r.type === "lobby" && r.floor > 0) {
        set.add(r.floor);
      }
    }
    return set;
  }, [rooms]);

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
      <ActiveQueueLines3D
        lifts={lifts}
        rooms={rooms}
        waitingMap={waitingMap}
        activeFloor={activeFloor}
        cutawayEnabled={cutawayEnabled}
        language={language}
      />
    </group>
  );
}
