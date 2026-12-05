"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_COLS,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
  TILE_WIDTH,
  TOWER_DEPTH,
  colToWorldX,
  floorToWorldY,
  getMaxUnlockedFloor,
} from "@/game/constants";
import type { RoomType } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const TOTAL_W = GRID_COLS * TILE_WIDTH;
const HALF_D = TOWER_DEPTH / 2;

export function BuildGhost() {
  const activeTool = useGameStore((s) => s.activeTool);
  const hoveredCell = useGameStore((s) => s.hoveredCell);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const setHoveredCell = useGameStore((s) => s.setHoveredCell);
  const canPlaceAt = useGameStore((s) => s.canPlaceAt);
  const placeAt = useGameStore((s) => s.placeAt);
  const demolishAt = useGameStore((s) => s.demolishAt);

  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);
  const totalFloors = maxUnlockedFloor - MIN_FLOOR + 1;
  const planeHeight = totalFloors * FLOOR_HEIGHT;
  const planeCenterY = floorToWorldY(MIN_FLOOR) + planeHeight / 2;

  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const lastCellRef = useRef<{ floor: number; col: number } | null>(null);
  const fillMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  // Clear hover indicator when returning to select mode
  useEffect(() => {
    if (activeTool === "select") {
      lastCellRef.current = null;
      setHoveredCell(null);
    }
  }, [activeTool, setHoveredCell]);

  // Smooth cartoon pulse on build ghost opacity
  useFrame(({ clock }) => {
    if (fillMatRef.current) {
      fillMatRef.current.opacity = 0.28 + 0.14 * Math.sin(clock.getElapsedTime() * 5.0);
    }
  });

  const snapPointToCell = (point: THREE.Vector3) => {
    const rawCol = Math.floor(point.x / TILE_WIDTH + GRID_COLS / 2);
    const rawFloor = Math.floor(point.y / FLOOR_HEIGHT);
    const col = Math.max(0, Math.min(GRID_COLS - 1, rawCol));
    const floor = Math.max(MIN_FLOOR, Math.min(maxUnlockedFloor, rawFloor));
    return { floor, col };
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const cell = snapPointToCell(e.point);
    const prev = lastCellRef.current;
    if (!prev || prev.floor !== cell.floor || prev.col !== cell.col) {
      lastCellRef.current = cell;
      setHoveredCell(cell);
    }
  };

  const handlePointerOut = () => {
    lastCellRef.current = null;
    setHoveredCell(null);
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const down = pointerDownRef.current;
    if (down) {
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (dist >= 6) return; // User was dragging OrbitControls
    }
    if (e.delta >= 6) return;

    const cell = snapPointToCell(e.point);
    if (activeTool === "demolish") {
      demolishAt(cell.floor, cell.col);
    } else if (activeTool !== "select") {
      placeAt(cell.floor, cell.col);
    }
  };

  // Compute exact preview box dimensions & validity
  const preview = useMemo(() => {
    if (!hoveredCell || activeTool === "select") return null;
    const { floor, col } = hoveredCell;

    if (activeTool === "demolish") {
      // Match hovered room or lift shaft bounds for clear demolition targeting
      const hitRoom = rooms.find(
        (r) => r.floor === floor && col >= r.col && col < r.col + r.width,
      );
      if (hitRoom) {
        const w = hitRoom.width * TILE_WIDTH;
        const cx = colToWorldX(hitRoom.col) + ((hitRoom.width - 1) * TILE_WIDTH) / 2;
        return {
          cx,
          cy: floorToWorldY(hitRoom.floor) + FLOOR_HEIGHT / 2,
          w,
          h: FLOOR_HEIGHT,
          color: "#ef4444",
          isDemolish: true,
        };
      }
      const hitLift = lifts.find(
        (l) => l.col === col && floor >= l.minFloor && floor <= l.maxFloor,
      );
      if (hitLift) {
        const span = hitLift.maxFloor - hitLift.minFloor + 1;
        const h = span * FLOOR_HEIGHT;
        return {
          cx: colToWorldX(hitLift.col),
          cy: floorToWorldY(hitLift.minFloor) + h / 2,
          w: TILE_WIDTH,
          h,
          color: "#ef4444",
          isDemolish: true,
        };
      }
      return {
        cx: colToWorldX(col),
        cy: floorToWorldY(floor) + FLOOR_HEIGHT / 2,
        w: TILE_WIDTH,
        h: FLOOR_HEIGHT,
        color: "#f87171",
        isDemolish: true,
      };
    }

    const check = canPlaceAt(activeTool, floor, col);
    const color = check.ok ? "#10b981" : "#ef4444";

    if (activeTool === "lift_standard" || activeTool === "lift_express") {
      const liftType = activeTool === "lift_express" ? "express" : "standard";
      const def = LIFT_DEFS[liftType];
      const topFloor = Math.min(maxUnlockedFloor, floor + def.defaultSpan - 1);
      const span = Math.max(1, topFloor - floor + 1);
      const h = span * FLOOR_HEIGHT;
      return {
        cx: colToWorldX(col),
        cy: floorToWorldY(floor) + h / 2,
        w: TILE_WIDTH,
        h,
        color,
        isDemolish: false,
      };
    }

    const roomDef = ROOM_DEFS[activeTool as RoomType];
    const w = roomDef.width * TILE_WIDTH;
    const cx = colToWorldX(col) + ((roomDef.width - 1) * TILE_WIDTH) / 2;
    return {
      cx,
      cy: floorToWorldY(floor) + FLOOR_HEIGHT / 2,
      w,
      h: FLOOR_HEIGHT,
      color,
      isDemolish: false,
    };
  }, [hoveredCell, activeTool, rooms, lifts, canPlaceAt, maxUnlockedFloor]);

  // Do not intercept pointer events when in select mode
  if (activeTool === "select") return null;

  return (
    <group name="build-ghost">
      {/* Invisible raycast plane along tower front face for effortless grid snapping */}
      <mesh
        position={[0, planeCenterY, HALF_D + 0.06]}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
      >
        <planeGeometry args={[TOTAL_W, planeHeight]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Glowing Cartoon Placement / Demolish Preview */}
      {preview && (
        <group position={[preview.cx, preview.cy, 0]}>
          {/* Translucent volume fill */}
          <mesh>
            <boxGeometry args={[preview.w - 0.04, preview.h - 0.04, TOWER_DEPTH + 0.08]} />
            <meshBasicMaterial
              ref={fillMatRef}
              color={preview.color}
              transparent
              opacity={0.34}
              depthWrite={false}
            />
          </mesh>

          {/* Crisp glowing front outline frame */}
          <mesh position={[0, preview.h / 2, HALF_D + 0.1]}>
            <boxGeometry args={[preview.w, 0.09, 0.09]} />
            <meshBasicMaterial color={preview.color} />
          </mesh>
          <mesh position={[0, -preview.h / 2, HALF_D + 0.1]}>
            <boxGeometry args={[preview.w, 0.09, 0.09]} />
            <meshBasicMaterial color={preview.color} />
          </mesh>
          <mesh position={[-preview.w / 2, 0, HALF_D + 0.1]}>
            <boxGeometry args={[0.09, preview.h, 0.09]} />
            <meshBasicMaterial color={preview.color} />
          </mesh>
          <mesh position={[preview.w / 2, 0, HALF_D + 0.1]}>
            <boxGeometry args={[0.09, preview.h, 0.09]} />
            <meshBasicMaterial color={preview.color} />
          </mesh>

          {/* Bold Red X Cross when in Demolish mode */}
          {preview.isDemolish && (
            <group position={[0, 0, HALF_D + 0.14]}>
              <mesh rotation={[0, 0, Math.PI / 4]}>
                <boxGeometry args={[Math.min(preview.w, preview.h) * 0.88, 0.18, 0.08]} />
                <meshBasicMaterial color="#fee2e2" />
              </mesh>
              <mesh rotation={[0, 0, -Math.PI / 4]}>
                <boxGeometry args={[Math.min(preview.w, preview.h) * 0.88, 0.18, 0.08]} />
                <meshBasicMaterial color="#fee2e2" />
              </mesh>
            </group>
          )}
        </group>
      )}
    </group>
  );
}
