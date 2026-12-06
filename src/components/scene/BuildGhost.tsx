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

function GhostOutline({ width, height, depth, color }: { width: number; height: number; depth: number; color: string }) {
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(width + 0.04, height + 0.04, depth + 0.04);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <lineSegments geometry={geometry}><lineBasicMaterial color={color} /></lineSegments>;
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
  const ghostMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const arrowGroupRef = useRef<THREE.Group | null>(null);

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
    if (ghostMatRef.current) {
      ghostMatRef.current.opacity = 0.34 + Math.sin(t * 6) * 0.1;
    }
    if (arrowGroupRef.current) {
      arrowGroupRef.current.position.z = Math.sin(t * 5.2) * 0.1;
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

      {/* Translucent placement preview box */}
      {ghostBox && (
        <group position={[ghostBox.x, ghostBox.y, ghostBox.z]}>
          <mesh>
            <boxGeometry args={[ghostBox.w, ghostBox.h, ghostBox.d]} />
            <meshStandardMaterial
              ref={ghostMatRef}
              color={ghostBox.color}
              emissive={ghostBox.color}
              emissiveIntensity={0.45}
              transparent
              opacity={0.38}
              depthWrite={false}
            />
          </mesh>

          <GhostOutline width={ghostBox.w} height={ghostBox.h} depth={ghostBox.d} color={ghostBox.color} />

          {/* Upper-floor stairwell opening indicator + same-side arrival arrow (U-shaped switchback stairs) */}
          {"isStairs" in ghostBox && ghostBox.isStairs && (() => {
            const dir = rotationToDir(buildRotation);
            const upperExitRotY = dirToRotationY(dir);
            return (
              <group position={[0, ghostBox.h / 2 + 0.12, 0]}>
                <GhostOutline
                  width={TILE_SIZE - 0.12}
                  height={0.22}
                  depth={TILE_SIZE - 0.12}
                  color={ghostBox.isValid ? "#818cf8" : "#fb7185"}
                />
                {/* Same-side upper exit pointer showing where commuters step off on floor + 1 */}
                <group rotation={[0, upperExitRotY, 0]}>
                  <mesh position={[0, 0.02, TILE_SIZE / 2 + 0.32]} rotation={[Math.PI / 2, 0, 0]}>
                    <coneGeometry args={[0.24, 0.36, 4]} />
                    <meshStandardMaterial
                      color={ghostBox.isValid ? "#818cf8" : "#fda4af"}
                      emissive={ghostBox.isValid ? "#6366f1" : "#f43f5e"}
                      emissiveIntensity={1.45}
                    />
                  </mesh>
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
            const chevColor = ok ? "#22d3ee" : "#fb7185";
            const chevEmissive = ok ? "#06b6d4" : "#f43f5e";
            return (
              <group rotation={[0, rotY, 0]}>
                {/* Sloped deck plane rising toward local +Z (the B1 exit end) */}
                <group rotation={[-slopeAngle, 0, 0]}>
                  <mesh>
                    <boxGeometry args={[S * 0.8, 0.04, slopeLen - 0.1]} />
                    <meshStandardMaterial
                      color={ok ? "#94a3b8" : "#fda4af"}
                      emissive={ok ? "#475569" : "#f43f5e"}
                      emissiveIntensity={0.5}
                      transparent
                      opacity={0.65}
                      depthWrite={false}
                    />
                  </mesh>
                  {[-0.3, 0, 0.3].map((t) => (
                    <group key={`rchev-${t}`} position={[0, 0.06, t * slopeLen]}>
                      <mesh position={[-0.2, 0, 0]} rotation={[0, Math.PI / 4, 0]}>
                        <boxGeometry args={[0.12, 0.06, 0.5]} />
                        <meshStandardMaterial color={chevColor} emissive={chevEmissive} emissiveIntensity={1.5} />
                      </mesh>
                      <mesh position={[0.2, 0, 0]} rotation={[0, -Math.PI / 4, 0]}>
                        <boxGeometry args={[0.12, 0.06, 0.5]} />
                        <meshStandardMaterial color={chevColor} emissive={chevEmissive} emissiveIntensity={1.5} />
                      </mesh>
                    </group>
                  ))}
                </group>
                {/* LOW end = B2 entry (green strip at floor level) */}
                <mesh position={[0, -H / 2 + 0.05, -L / 2 - 0.08]}>
                  <boxGeometry args={[S * 0.8, 0.08, 0.16]} />
                  <meshStandardMaterial color="#4ade80" emissive="#22c55e" emissiveIntensity={1.4} />
                </mesh>
                {/* HIGH end = B1 exit (amber strip at floor + 1 level) + exit pointer */}
                <mesh position={[0, H / 2, L / 2 + 0.08]}>
                  <boxGeometry args={[S * 0.8, 0.08, 0.16]} />
                  <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.4} />
                </mesh>
                <group position={[0, H / 2, L / 2 + 0.2]}>
                  <group ref={arrowGroupRef}>
                    <mesh position={[0, 0.04, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
                      <coneGeometry args={[0.24, 0.36, 4]} />
                      <meshStandardMaterial color={chevColor} emissive={chevEmissive} emissiveIntensity={1.45} />
                    </mesh>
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
                  {/* Doorway threshold highlight strip */}
                  <mesh position={[0, 0, 0.04]}>
                    <boxGeometry args={[Math.min(faceWidth * 0.62, TILE_SIZE * 0.9), 0.07, 0.12]} />
                    <meshStandardMaterial
                      color={ghostBox.isValid ? "#34d399" : "#fb7185"}
                      emissive={ghostBox.isValid ? "#10b981" : "#f43f5e"}
                      emissiveIntensity={1.2}
                    />
                  </mesh>
                  {/* Animated directional chevron arrow pointing along rotated facing */}
                  <group ref={arrowGroupRef}>
                    {/* Chevron left wing */}
                    <mesh position={[-0.22, 0.04, 0.42]} rotation={[0, Math.PI / 4, 0]}>
                      <boxGeometry args={[0.14, 0.09, 0.56]} />
                      <meshStandardMaterial
                        color={ghostBox.isValid ? "#22d3ee" : "#fb7185"}
                        emissive={ghostBox.isValid ? "#06b6d4" : "#f43f5e"}
                        emissiveIntensity={1.5}
                      />
                    </mesh>
                    {/* Chevron right wing */}
                    <mesh position={[0.22, 0.04, 0.42]} rotation={[0, -Math.PI / 4, 0]}>
                      <boxGeometry args={[0.14, 0.09, 0.56]} />
                      <meshStandardMaterial
                        color={ghostBox.isValid ? "#22d3ee" : "#fb7185"}
                        emissive={ghostBox.isValid ? "#06b6d4" : "#f43f5e"}
                        emissiveIntensity={1.5}
                      />
                    </mesh>
                    {/* Center pointer tip */}
                    <mesh position={[0, 0.04, 0.58]} rotation={[Math.PI / 2, 0, 0]}>
                      <coneGeometry args={[0.24, 0.36, 4]} />
                      <meshStandardMaterial
                        color={ghostBox.isValid ? "#34d399" : "#fda4af"}
                        emissive={ghostBox.isValid ? "#10b981" : "#f43f5e"}
                        emissiveIntensity={1.45}
                      />
                    </mesh>
                  </group>
                </group>
              </group>
            );
          })()}

          {/* Bold red X cross on demolish tool */}
          {ghostBox.isDemolish && (
            <group position={[0, ghostBox.h / 2 + 0.08, 0]}>
              <mesh rotation={[0, Math.PI / 4, 0]}>
                <boxGeometry args={[TILE_SIZE * 0.9, 0.12, 0.22]} />
                <meshBasicMaterial color="#ef4444" />
              </mesh>
              <mesh rotation={[0, -Math.PI / 4, 0]}>
                <boxGeometry args={[TILE_SIZE * 0.9, 0.12, 0.22]} />
                <meshBasicMaterial color="#ef4444" />
              </mesh>
            </group>
          )}
        </group>
      )}
    </group>
  );
}
