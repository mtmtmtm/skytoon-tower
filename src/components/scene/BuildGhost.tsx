"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  INITIAL_PLOT_BOUNDS,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
  getMaxUnlockedFloor,
  getRotatedDimensions,
  rotationToDir,
  rowToWorldZ,
  worldToGrid,
} from "@/game/constants";
import type { BuildTool, CardinalDir, RoomType } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { dirToRotationY } from "./CartoonMaterials";
import { getPlotFrame } from "./RoomModels";

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const CHEVRON_CONE = new THREE.ConeGeometry(0.2, 0.32, 4);

const PRISM_MAT = new THREE.MeshStandardMaterial({
  color: "#34d399",
  emissive: "#34d399",
  emissiveIntensity: 0.72,
  transparent: true,
  opacity: 0.26,
  depthWrite: false,
  roughness: 0.18,
  metalness: 0.08,
});
const PAD_MAT = new THREE.MeshBasicMaterial({
  color: "#34d399",
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const SCAN_MAT = new THREE.MeshBasicMaterial({
  color: "#34d399",
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const LINE_VALID = new THREE.LineBasicMaterial({ color: "#34d399", transparent: true, opacity: 1 });
const LINE_BLOCK = new THREE.LineBasicMaterial({ color: "#fb7185", transparent: true, opacity: 1 });
const LINE_DEMO = new THREE.LineBasicMaterial({ color: "#f43f5e", transparent: true, opacity: 1 });
const LINE_STAIR = new THREE.LineBasicMaterial({ color: "#818cf8", transparent: true, opacity: 1 });
const LINE_STAIR_BAD = new THREE.LineBasicMaterial({ color: "#fb7185", transparent: true, opacity: 1 });
const BRACKET_VALID = new THREE.MeshBasicMaterial({ color: "#6ee7b7", transparent: true, opacity: 0.95, toneMapped: false });
const BRACKET_BLOCK = new THREE.MeshBasicMaterial({ color: "#fb7185", transparent: true, opacity: 0.95, toneMapped: false });
const BRACKET_DEMO = new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, opacity: 0.95, toneMapped: false });
const BRACKET_STAIR = new THREE.MeshBasicMaterial({ color: "#a5b4fc", transparent: true, opacity: 0.95, toneMapped: false });
const CHEV_VALID = new THREE.MeshStandardMaterial({ color: "#34d399", emissive: "#10b981", emissiveIntensity: 1.45, toneMapped: false });
const CHEV_BLOCK = new THREE.MeshStandardMaterial({ color: "#fb7185", emissive: "#f43f5e", emissiveIntensity: 1.45, toneMapped: false });
const THRESH_VALID = new THREE.MeshStandardMaterial({ color: "#6ee7b7", emissive: "#10b981", emissiveIntensity: 1.2, toneMapped: false });
const THRESH_BLOCK = new THREE.MeshStandardMaterial({ color: "#fda4af", emissive: "#f43f5e", emissiveIntensity: 1.2, toneMapped: false });
const RAMP_OK = new THREE.MeshStandardMaterial({
  color: "#94a3b8",
  emissive: "#475569",
  emissiveIntensity: 0.45,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});
const RAMP_BAD = new THREE.MeshStandardMaterial({
  color: "#fda4af",
  emissive: "#f43f5e",
  emissiveIntensity: 0.55,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});
const ENTRY_GREEN = new THREE.MeshStandardMaterial({ color: "#4ade80", emissive: "#22c55e", emissiveIntensity: 1.55, toneMapped: false });
const EXIT_AMBER = new THREE.MeshStandardMaterial({ color: "#fbbf24", emissive: "#f59e0b", emissiveIntensity: 1.55, toneMapped: false });
const RAMP_CHEV_OK = new THREE.MeshStandardMaterial({ color: "#22d3ee", emissive: "#06b6d4", emissiveIntensity: 1.5, toneMapped: false });
const RAMP_CHEV_BAD = new THREE.MeshStandardMaterial({ color: "#fb7185", emissive: "#f43f5e", emissiveIntensity: 1.5, toneMapped: false });
const STAIR_TREAD = new THREE.MeshStandardMaterial({ color: "#c7d2fe", emissive: "#818cf8", emissiveIntensity: 0.8, transparent: true, opacity: 0.85, depthWrite: false });
const STAIR_TREAD_BAD = new THREE.MeshStandardMaterial({ color: "#fecdd3", emissive: "#fb7185", emissiveIntensity: 0.7, transparent: true, opacity: 0.85, depthWrite: false });
const STAIR_PAD = new THREE.MeshStandardMaterial({ color: "#818cf8", emissive: "#6366f1", emissiveIntensity: 1.1, transparent: true, opacity: 0.72, depthWrite: false });
const STAIR_PAD_BAD = new THREE.MeshStandardMaterial({ color: "#fb7185", emissive: "#f43f5e", emissiveIntensity: 0.9, transparent: true, opacity: 0.72, depthWrite: false });
const DEMO_X = new THREE.MeshBasicMaterial({ color: "#ef4444", toneMapped: false });

function isRoomTool(tool: BuildTool): tool is RoomType {
  return tool in ROOM_DEFS;
}

/**
 * car_ramp climb direction (mirrors getCarRampEndpoints): horizontal (width >= depth) ramps climb
 * West when facing "w", else East; vertical ramps climb North when facing "n", else South.
 */
function getRampClimbDir(facing: CardinalDir, width: number, depth: number): CardinalDir {
  if (width >= depth) return facing === "w" ? "w" : "e";
  return facing === "n" ? "n" : "s";
}

function GhostOutline({
  width,
  height,
  depth,
  material,
}: {
  width: number;
  height: number;
  depth: number;
  material: THREE.Material;
}) {
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(width + 0.05, height + 0.05, depth + 0.05);
    const edges = new THREE.EdgesGeometry(box, 15);
    box.dispose();
    return edges;
  }, [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <lineSegments geometry={geometry} material={material} />;
}

function CornerBrackets({
  w,
  h,
  d,
  material,
}: {
  w: number;
  h: number;
  d: number;
  material: THREE.Material;
}) {
  const len = Math.min(0.36, w * 0.22, Math.max(0.12, h * 0.42), d * 0.22);
  const t = 0.03;
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const corners: [number, number, number][] = [
    [-hw, -hh, -hd],
    [hw, -hh, -hd],
    [-hw, -hh, hd],
    [hw, -hh, hd],
    [-hw, hh, -hd],
    [hw, hh, -hd],
    [-hw, hh, hd],
    [hw, hh, hd],
  ];
  return (
    <group>
      {corners.map(([x, y, z], i) => {
        const sx = x < 0 ? 1 : -1;
        const sy = y < 0 ? 1 : -1;
        const sz = z < 0 ? 1 : -1;
        return (
          <group key={i} position={[x, y, z]}>
            <mesh geometry={UNIT_BOX} material={material} position={[(len / 2) * sx, 0, 0]} scale={[len, t, t]} />
            <mesh geometry={UNIT_BOX} material={material} position={[0, (len / 2) * sy, 0]} scale={[t, len, t]} />
            <mesh geometry={UNIT_BOX} material={material} position={[0, 0, (len / 2) * sz]} scale={[t, t, len]} />
          </group>
        );
      })}
    </group>
  );
}

export function BuildGhost() {
  const activeTool = useGameStore((s) => s.activeTool);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const buildRotation = useGameStore((s) => s.buildRotation);
  const hoveredCell = useGameStore((s) => s.hoveredCell);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const setHoveredCell = useGameStore((s) => s.setHoveredCell);
  const canPlaceAt = useGameStore((s) => s.canPlaceAt);
  const placeAt = useGameStore((s) => s.placeAt);
  const demolishAt = useGameStore((s) => s.demolishAt);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const funds = useGameStore((s) => s.funds);
  const plotBounds = useGameStore((s) => s.plotBounds) ?? INITIAL_PLOT_BOUNDS;
  const frame = getPlotFrame(plotBounds);
  // Expandable complex: the raycast plane & hover bounds follow the current land plot
  const inPlot = (col: number, row: number) =>
    col >= plotBounds.minCol && col <= plotBounds.maxCol && row >= plotBounds.minRow && row <= plotBounds.maxRow;

  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const shiftPaintingRef = useRef<boolean>(false);
  const lastPaintedKeyRef = useRef<string | null>(null);
  const arrowGroupRef = useRef<THREE.Group | null>(null);
  const scanRef = useRef<THREE.Mesh | null>(null);
  const ghostSizeRef = useRef({ w: 1, h: 1, d: 1 });

  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);
  const planeY = floorToWorldY(activeFloor) + 0.18;

  useEffect(() => {
    downPosRef.current = null;
    shiftPaintingRef.current = false;
    lastPaintedKeyRef.current = null;
    setHoveredCell(null);
  }, [activeFloor, activeTool, setHoveredCell]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const pulse = 0.5 + Math.sin(t * 5.4) * 0.5;
    PRISM_MAT.opacity = 0.18 + pulse * 0.14;
    LINE_VALID.opacity = 0.55 + pulse * 0.45;
    LINE_BLOCK.opacity = LINE_VALID.opacity;
    LINE_DEMO.opacity = LINE_VALID.opacity;
    LINE_STAIR.opacity = 0.7 + pulse * 0.3;
    BRACKET_VALID.opacity = 0.65 + pulse * 0.35;
    BRACKET_BLOCK.opacity = BRACKET_VALID.opacity;
    BRACKET_DEMO.opacity = BRACKET_VALID.opacity;
    BRACKET_STAIR.opacity = BRACKET_VALID.opacity;
    if (arrowGroupRef.current) {
      arrowGroupRef.current.position.z = Math.sin(t * 5.2) * 0.08;
    }
    const scan = scanRef.current;
    if (scan) {
      const u = Math.sin(t * 2.15) * 0.5 + 0.5;
      const size = ghostSizeRef.current;
      scan.position.y = (u - 0.5) * size.h;
      scan.scale.set(size.w * 0.9, 0.028, size.d * 0.9);
    }
  });

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (activeTool === "select") return;
    e.stopPropagation();

    const { col, row } = worldToGrid(e.point.x, e.point.z);
    if (!inPlot(col, row)) {
      if (hoveredCell !== null) setHoveredCell(null);
      return;
    }

    if (
      !hoveredCell ||
      hoveredCell.floor !== activeFloor ||
      hoveredCell.col !== col ||
      hoveredCell.row !== row
    ) {
      setHoveredCell({ floor: activeFloor, col, row });
    }

    // Shift + Drag painting for 1x1 corridors & lobbies
    if (
      shiftPaintingRef.current &&
      (activeTool === "corridor" || activeTool === "lobby") &&
      (e.buttons & 1) === 1
    ) {
      const key = `${activeFloor}:${col}:${row}`;
      if (lastPaintedKeyRef.current !== key) {
        lastPaintedKeyRef.current = key;
        placeAt(activeFloor, col, row);
      }
    }
  };

  const handlePointerOut = () => {
    downPosRef.current = null;
    shiftPaintingRef.current = false;
    lastPaintedKeyRef.current = null;
    if (hoveredCell !== null) setHoveredCell(null);
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (activeTool === "select" || e.button !== 0) return;
    downPosRef.current = { x: e.clientX, y: e.clientY };

    if (e.shiftKey && (activeTool === "corridor" || activeTool === "lobby")) {
      e.stopPropagation();
      shiftPaintingRef.current = true;
      const { col, row } = worldToGrid(e.point.x, e.point.z);
      if (inPlot(col, row)) {
        lastPaintedKeyRef.current = `${activeFloor}:${col}:${row}`;
        placeAt(activeFloor, col, row);
      }
    }
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    const wasPainting = shiftPaintingRef.current;
    shiftPaintingRef.current = false;
    lastPaintedKeyRef.current = null;
    if (activeTool === "select" || e.button !== 0) return;
    const start = downPosRef.current;
    downPosRef.current = null;
    if (wasPainting) {
      e.stopPropagation();
      return;
    }
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 6) return; // User was orbiting the camera

    e.stopPropagation();
    const { col, row } = worldToGrid(e.point.x, e.point.z);
    if (!inPlot(col, row)) return;

    if (activeTool === "demolish") {
      demolishAt(activeFloor, col, row);
    } else {
      placeAt(activeFloor, col, row);
    }
  };

  const ghostBox = useMemo(() => {
    if (activeTool === "select" || !hoveredCell || hoveredCell.floor !== activeFloor) return null;
    const { floor, col, row } = hoveredCell;

    if (activeTool === "demolish") {
      return {
        x: colToWorldX(col),
        y: floorToWorldY(floor) + FLOOR_HEIGHT * 0.4,
        z: rowToWorldZ(row),
        w: TILE_SIZE - 0.12,
        h: FLOOR_HEIGHT * 0.72,
        d: TILE_SIZE - 0.12,
        color: "#ef4444",
        isDemolish: true,
        isValid: false,
        showOrientationArrow: false,
        arrowLocalY: 0,
      };
    }

    const check = canPlaceAt(activeTool, floor, col, row);
    const color = check.ok ? "#22c55e" : "#f43f5e";

    if (
      activeTool === "lift_standard" ||
      activeTool === "lift_express" ||
      activeTool === "lift_service"
    ) {
      const def =
        activeTool === "lift_standard"
          ? LIFT_DEFS.standard
          : activeTool === "lift_express"
            ? LIFT_DEFS.express
            : LIFT_DEFS.service;
      const clampedMin = Math.max(MIN_FLOOR, Math.min(floor, maxUnlockedFloor));
      const clampedMax = Math.min(maxUnlockedFloor, clampedMin + def.defaultSpan - 1);
      const span = Math.max(1, clampedMax - clampedMin + 1);
      const height = span * FLOOR_HEIGHT;
      const centerY = floorToWorldY(clampedMin) + height / 2;
      return {
        x: colToWorldX(col),
        y: centerY,
        z: rowToWorldZ(row),
        w: TILE_SIZE - 0.16,
        h: height - 0.12,
        d: TILE_SIZE - 0.16,
        color,
        isDemolish: false,
        isValid: check.ok,
        showOrientationArrow: true,
        arrowLocalY: floorToWorldY(floor) - centerY + 0.22,
      };
    }

    if (isRoomTool(activeTool)) {
      const def = ROOM_DEFS[activeTool];
      const { width, depth } = getRotatedDimensions(def, buildRotation);
      const w = width * TILE_SIZE;
      const d = depth * TILE_SIZE;
      const isFlatTile =
        activeTool === "corridor" ||
        activeTool === "lobby" ||
        activeTool === "door" ||
        activeTool === "garden" ||
        activeTool === "road" ||
        activeTool === "carpark";
      const isStairs = activeTool === "stairs";
      // Double-height 3×2×2 halls preview 2 floors tall; car ramps rise one full floor to B1
      const isDoubleHeight = (def.heightFloors ?? 1) >= 2;
      const h = isFlatTile
        ? 0.34
        : isDoubleHeight
          ? FLOOR_HEIGHT * 2 - 0.12
          : isStairs || activeTool === "car_ramp"
            ? FLOOR_HEIGHT - 0.08
            : FLOOR_HEIGHT * 0.72;
      const centerCol = col + (width - 1) / 2;
      const centerRow = row + (depth - 1) / 2;
      const centerY = floorToWorldY(floor) + h / 2 + 0.04;
      return {
        x: colToWorldX(centerCol),
        y: centerY,
        z: rowToWorldZ(centerRow),
        w: w - 0.1,
        h,
        d: d - 0.1,
        color,
        isDemolish: false,
        isValid: check.ok,
        isStairs,
        rampClimbDir: activeTool === "car_ramp" ? getRampClimbDir(rotationToDir(buildRotation), width, depth) : null,
        showOrientationArrow: !isFlatTile && activeTool !== "car_ramp",
        arrowLocalY: floorToWorldY(floor) - centerY + 0.22,
      };
    }

    return null;
  }, [activeTool, activeFloor, buildRotation, hoveredCell, canPlaceAt, maxUnlockedFloor, rooms, lifts, funds, sandboxMode, plotBounds]);

  const hologram = ghostBox?.isDemolish ? "#f43f5e" : ghostBox?.isValid ? "#34d399" : "#fb7185";
  if (ghostBox) {
    ghostSizeRef.current.w = ghostBox.w;
    ghostSizeRef.current.h = ghostBox.h;
    ghostSizeRef.current.d = ghostBox.d;
    PRISM_MAT.color.set(hologram);
    PRISM_MAT.emissive.set(hologram);
    PAD_MAT.color.set(hologram);
    SCAN_MAT.color.set(hologram);
  }
  const lineMat = ghostBox?.isDemolish ? LINE_DEMO : ghostBox?.isValid ? LINE_VALID : LINE_BLOCK;
  const bracketMat = ghostBox?.isDemolish ? BRACKET_DEMO : ghostBox?.isValid ? BRACKET_VALID : BRACKET_BLOCK;
  const chevMat = ghostBox?.isValid ? CHEV_VALID : CHEV_BLOCK;
  const threshMat = ghostBox?.isValid ? THRESH_VALID : THRESH_BLOCK;

  if (activeTool === "select") return null;

  return (
    <group>
      {/* Horizontal 2D build raycast plane on activeFloor */}
      <mesh
        position={[frame.cx, planeY, frame.cz]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <planeGeometry args={[frame.w, frame.d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {/* Holographic architectural placement prism */}
      {ghostBox && (
        <group position={[ghostBox.x, ghostBox.y, ghostBox.z]}>
          <mesh
            geometry={UNIT_BOX}
            scale={[ghostBox.w, ghostBox.h, ghostBox.d]}
            material={PRISM_MAT}
          />
          <mesh
            geometry={UNIT_PLANE}
            material={PAD_MAT}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -ghostBox.h / 2 + 0.02, 0]}
            scale={[ghostBox.w * 1.04, ghostBox.d * 1.04, 1]}
          />
          <mesh ref={scanRef} geometry={UNIT_BOX} material={SCAN_MAT} />
          <GhostOutline width={ghostBox.w} height={ghostBox.h} depth={ghostBox.d} material={lineMat} />
          <CornerBrackets w={ghostBox.w} h={ghostBox.h} d={ghostBox.d} material={bracketMat} />

          {/* Upper-floor stairwell opening indicator + same-side arrival arrow (U-shaped switchback stairs) */}
          {"isStairs" in ghostBox && ghostBox.isStairs && (() => {
            const dir = rotationToDir(buildRotation);
            const upperExitRotY = dirToRotationY(dir);
            const treadMat = ghostBox.isValid ? STAIR_TREAD : STAIR_TREAD_BAD;
            const padMat = ghostBox.isValid ? STAIR_PAD : STAIR_PAD_BAD;
            const stairLine = ghostBox.isValid ? LINE_STAIR : LINE_STAIR_BAD;
            return (
              <group rotation={[0, upperExitRotY, 0]}>
                {[0, 1, 2, 3].map((i) => (
                  <mesh
                    key={`tread-${i}`}
                    geometry={UNIT_BOX}
                    material={treadMat}
                    position={[0, -ghostBox.h * 0.38 + i * ghostBox.h * 0.2, -0.42 + i * 0.26]}
                    scale={[TILE_SIZE * 0.62, 0.045, 0.22]}
                  />
                ))}
                <group position={[0, ghostBox.h / 2 + 0.16, 0]}>
                  <mesh
                    geometry={UNIT_BOX}
                    material={padMat}
                    scale={[TILE_SIZE - 0.16, 0.06, TILE_SIZE - 0.16]}
                  />
                  <GhostOutline
                    width={TILE_SIZE - 0.12}
                    height={0.22}
                    depth={TILE_SIZE - 0.12}
                    material={stairLine}
                  />
                  <CornerBrackets w={TILE_SIZE - 0.18} h={0.22} d={TILE_SIZE - 0.18} material={BRACKET_STAIR} />
                  {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
                    <mesh
                      key={`post-${i}`}
                      geometry={UNIT_BOX}
                      material={padMat}
                      position={[x * (TILE_SIZE * 0.38), -0.02, z * (TILE_SIZE * 0.38)]}
                      scale={[0.04, 0.28, 0.04]}
                    />
                  ))}
                  <mesh
                    geometry={CHEVRON_CONE}
                    material={padMat}
                    position={[0, 0.08, TILE_SIZE / 2 + 0.34]}
                    rotation={[Math.PI / 2, 0, 0]}
                  />
                </group>
              </group>
            );
          })()}

          {/* car_ramp: LOW (B2 entry) -> HIGH (B1 exit) slope preview with uphill chevrons */}
          {"rampClimbDir" in ghostBox && ghostBox.rampClimbDir && (() => {
            const climb = ghostBox.rampClimbDir;
            const rotY = dirToRotationY(climb);
            const isEW = climb === "e" || climb === "w";
            const L = isEW ? ghostBox.w : ghostBox.d;
            const S = isEW ? ghostBox.d : ghostBox.w;
            const H = ghostBox.h;
            const slopeAngle = Math.atan2(H, L);
            const slopeLen = Math.hypot(L, H);
            const ok = ghostBox.isValid;
            const rampMat = ok ? RAMP_OK : RAMP_BAD;
            const rampChev = ok ? RAMP_CHEV_OK : RAMP_CHEV_BAD;
            return (
              <group rotation={[0, rotY, 0]}>
                {/* Sloped deck plane rising toward local +Z (the B1 exit end) */}
                <group rotation={[-slopeAngle, 0, 0]}>
                  <mesh geometry={UNIT_BOX} material={rampMat} scale={[S * 0.8, 0.04, slopeLen - 0.1]} />
                  {[-0.3, 0, 0.3].map((t) => (
                    <group key={`rchev-${t}`} position={[0, 0.06, t * slopeLen]}>
                      <mesh geometry={UNIT_BOX} material={rampChev} position={[-0.2, 0, 0]} rotation={[0, Math.PI / 4, 0]} scale={[0.1, 0.05, 0.42]} />
                      <mesh geometry={UNIT_BOX} material={rampChev} position={[0.2, 0, 0]} rotation={[0, -Math.PI / 4, 0]} scale={[0.1, 0.05, 0.42]} />
                    </group>
                  ))}
                </group>
                {/* LOW end = B2 entry (green) */}
                <mesh geometry={UNIT_BOX} material={ENTRY_GREEN} position={[0, -H / 2 + 0.05, -L / 2 - 0.08]} scale={[S * 0.8, 0.08, 0.16]} />
                <mesh geometry={UNIT_BOX} material={ENTRY_GREEN} position={[0, -H / 2 + 0.22, -L / 2 - 0.08]} scale={[0.06, 0.36, 0.06]} />
                {/* HIGH end = B1 exit (amber) + exit pointer */}
                <mesh geometry={UNIT_BOX} material={EXIT_AMBER} position={[0, H / 2, L / 2 + 0.08]} scale={[S * 0.8, 0.08, 0.16]} />
                <mesh geometry={UNIT_BOX} material={EXIT_AMBER} position={[0, H / 2 + 0.2, L / 2 + 0.08]} scale={[0.06, 0.36, 0.06]} />
                <group position={[0, H / 2, L / 2 + 0.2]}>
                  <group ref={arrowGroupRef}>
                    <mesh geometry={CHEVRON_CONE} material={rampChev} position={[0, 0.04, 0.3]} rotation={[Math.PI / 2, 0, 0]} />
                  </group>
                </group>
              </group>
            );
          })()}

          {/* Glowing emerald/cyan doorway orientation chevron arrow pointing in exact buildRotation direction */}
          {ghostBox.showOrientationArrow && (() => {
            const dir = rotationToDir(buildRotation);
            const rotY = dirToRotationY(dir);
            const isEW = dir === "e" || dir === "w";
            const edgeDist = isEW ? ghostBox.w / 2 : ghostBox.d / 2;
            const faceWidth = isEW ? ghostBox.d : ghostBox.w;
            return (
              <group position={[0, ghostBox.arrowLocalY, 0]} rotation={[0, rotY, 0]}>
                <group position={[0, 0, edgeDist]}>
                  <mesh
                    geometry={UNIT_BOX}
                    material={threshMat}
                    position={[0, 0, 0.04]}
                    scale={[Math.min(faceWidth * 0.62, TILE_SIZE * 0.9), 0.06, 0.1]}
                  />
                  <group ref={arrowGroupRef}>
                    <mesh geometry={UNIT_BOX} material={chevMat} position={[-0.18, 0.04, 0.36]} rotation={[0, Math.PI / 4, 0]} scale={[0.1, 0.055, 0.42]} />
                    <mesh geometry={UNIT_BOX} material={chevMat} position={[0.18, 0.04, 0.36]} rotation={[0, -Math.PI / 4, 0]} scale={[0.1, 0.055, 0.42]} />
                    <mesh geometry={CHEVRON_CONE} material={chevMat} position={[0, 0.04, 0.52]} rotation={[Math.PI / 2, 0, 0]} />
                  </group>
                </group>
              </group>
            );
          })()}

          {/* Bold red X cross on demolish tool */}
          {ghostBox.isDemolish && (
            <group position={[0, ghostBox.h / 2 + 0.08, 0]}>
              <mesh geometry={UNIT_BOX} material={DEMO_X} rotation={[0, Math.PI / 4, 0]} scale={[TILE_SIZE * 0.9, 0.1, 0.16]} />
              <mesh geometry={UNIT_BOX} material={DEMO_X} rotation={[0, -Math.PI / 4, 0]} scale={[TILE_SIZE * 0.9, 0.1, 0.16]} />
            </group>
          )}
        </group>
      )}
    </group>
  );
}
