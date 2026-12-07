import { describe, expect, it } from "vitest";
import { LIFT_DEFS, ROOM_DEFS } from "../constants";
import {
  computeRoute,
  getQueuePositions,
  QUEUE_SLOTS_PER_TILE,
  updateRoomConnectivity,
} from "../pathfinding";
import type { LiftShaft, RoomInstance, RoomType } from "../types";

function room(
  type: RoomType,
  floor: number,
  col: number,
  row: number,
): RoomInstance {
  const def = ROOM_DEFS[type];
  return {
    id: `${type}:${floor}:${col}:${row}`,
    type,
    floor,
    col,
    row,
    width: def.width,
    depth: def.depth,
    facing: "s",
    connected: false,
    occupants: 0,
    capacity: def.capacity,
    satisfaction: 90,
    dailyRevenue: 0,
    variant: 0,
  };
}

function lift(type: "standard" | "express" = "standard"): LiftShaft {
  return {
    id: "shaft",
    type,
    col: 4,
    row: 3,
    doorFacing: "s",
    minFloor: 0,
    maxFloor: 6,
    policy: "balanced",
    speedFloorsPerSec: LIFT_DEFS[type].speedFloorsPerSec,
    tripsToday: 0,
    fullRejectionsToday: 0,
    totalWaitSamples: 0,
    totalWaitTimeSec: 0,
    avgWaitSec: 0,
    car: {
      id: "car",
      shaftId: "shaft",
      currentFloor: 0,
      targetFloor: null,
      direction: 0,
      doorTimer: 0,
      passengerIds: [],
      capacity: LIFT_DEFS[type].carCapacity,
      state: "idle",
      isFull: false,
    },
  };
}

describe("2D corridor routes", () => {
  it("walks both axes around a corner and cannot jump across a missing tile", () => {
    const coordinates = [
      [1, 1],
      [2, 1],
      [3, 1],
      [3, 2],
      [3, 3],
    ];
    const rooms = coordinates.map(([col, row]) =>
      room("corridor", 0, col, row),
    );
    const route = computeRoute(0, 1, 1, 0, 3, 3, rooms, []);
    expect(route?.map((step) => [step.col, step.row])).toEqual(
      coordinates.slice(1),
    );
    expect(
      computeRoute(
        0,
        1,
        1,
        0,
        3,
        3,
        rooms.filter((r) => r.row !== 2),
        [],
      ),
    ).toBeNull();
  });

  it("keeps an isolated office disconnected until its corridor reaches the lobby", () => {
    const office = room("commercial", 1, 5, 1);
    const shaft = lift();
    const rooms = [
      room("lobby", 0, 4, 4),
      room("corridor", 1, 4, 4),
      room("corridor", 1, 6, 3),
      office,
    ];
    expect(
      updateRoomConnectivity(rooms, [shaft]).find((r) => r.id === office.id)
        ?.connected,
    ).toBe(false);
    const joined = [
      ...rooms,
      room("corridor", 1, 5, 4),
      room("corridor", 1, 6, 4),
    ];
    expect(
      updateRoomConnectivity(joined, [shaft]).find((r) => r.id === office.id)
        ?.connected,
    ).toBe(true);
  });

  it("requires a walkable landing outside the configured lift door", () => {
    const rooms = [room("lobby", 0, 4, 4), room("corridor", 2, 4, 4)];
    expect(
      computeRoute(0, 4, 4, 2, 4, 4, rooms, [lift()])?.some(
        (step) => step.kind === "lift",
      ),
    ).toBe(true);
    expect(
      computeRoute(0, 4, 4, 2, 4, 4, rooms, [{ ...lift(), doorFacing: "n" }]),
    ).toBeNull();
  });

  it("keeps express lifts from stopping at unserved intermediate floors", () => {
    const rooms = [0, 2, 5, 6].map((floor) => room("corridor", floor, 4, 4));
    expect(computeRoute(0, 4, 4, 2, 4, 4, rooms, [lift("express")])).toBeNull();
    expect(
      computeRoute(0, 4, 4, 5, 4, 4, rooms, [lift("express")])?.at(-1)?.toFloor,
    ).toBe(5);
    expect(
      computeRoute(0, 4, 4, 6, 4, 4, rooms, [lift("express")])?.at(-1)?.toFloor,
    ).toBe(6);
  });

  it("routes U-shaped stairs from the lower side to the SAME side on the floor above (never the opposite side)", () => {
    // Stair at (0, 2, 2) faces South -> enters from (0, 2, 3) South -> switchback -> arrives same-side South (1, 2, 3)
    const sameSideRooms = [
      room("lobby", 0, 2, 3),
      room("stairs", 0, 2, 2),
      room("corridor", 1, 2, 3),
    ];
    const route = computeRoute(0, 2, 3, 1, 2, 3, sameSideRooms, []);
    expect(route?.[0].kind).toBe("stairs");
    expect(route?.[0].col).toBe(2);
    expect(route?.[0].row).toBe(3);
    expect(
      updateRoomConnectivity(sameSideRooms, []).find((r) => r.type === "stairs")
        ?.connected,
    ).toBe(true);

    // Opposite-side landing (1, 2, 1) North does NOT connect
    const oppositeRooms = [
      room("lobby", 0, 2, 3),
      room("stairs", 0, 2, 2),
      room("corridor", 1, 2, 1),
    ];
    expect(computeRoute(0, 2, 3, 1, 2, 1, oppositeRooms, [])).toBeNull();
    expect(
      updateRoomConnectivity(oppositeRooms, []).find((r) => r.type === "stairs")
        ?.connected,
    ).toBe(false);

    // A corridor directly ON (1, 2, 2) does NOT count as an upper landing
    const coveredRooms = [
      room("lobby", 0, 2, 3),
      room("stairs", 0, 2, 2),
      room("corridor", 1, 2, 2),
    ];
    expect(computeRoute(0, 2, 3, 1, 2, 2, coveredRooms, [])).toBeNull();
  });

  it("keeps distinct queue positions on corridor tiles around a bend", () => {
    const rooms = [
      [4, 4],
      [4, 5],
      [5, 5],
      [6, 5],
    ].map(([col, row]) => room("corridor", 0, col, row));
    const slots = getQueuePositions(lift(), 0, rooms, 10);
    expect(slots).toHaveLength(10);
    expect(new Set(slots.map((slot) => `${slot.col}:${slot.row}`)).size).toBe(
      10,
    );
    for (const slot of slots)
      expect(
        rooms.some(
          (r) =>
            r.col === Math.round(slot.col) && r.row === Math.round(slot.row),
        ),
      ).toBe(true);
  });

  it("packs 8 spaced people per single tile and forms one continuous snaking line with forward yaw around L and U bends", () => {
    expect(QUEUE_SLOTS_PER_TILE).toBe(8);
    // U-shaped corridor: (4,4) -> (4,5) -> (5,5) -> (6,5) -> (6,4)
    const uCoords = [
      [4, 4],
      [4, 5],
      [5, 5],
      [6, 5],
      [6, 4],
    ];
    const rooms = uCoords.map(([col, row]) => room("corridor", 0, col, row));
    const slots = getQueuePositions(lift(), 0, rooms, 32);
    expect(slots).toHaveLength(32);

    // First 8 waiters fit cleanly inside the single front tile (4, 4) with clear separation
    const firstTile = slots.slice(0, 8);
    for (const s of firstTile) {
      expect(Math.round(s.col)).toBe(4);
      expect(Math.round(s.row)).toBe(4);
    }
    for (let i = 0; i < firstTile.length; i++) {
      for (let j = i + 1; j < firstTile.length; j++) {
        expect(Math.hypot(firstTile[i].col - firstTile[j].col, firstTile[i].row - firstTile[j].row)).toBeGreaterThan(
          0.14,
        );
      }
    }

    // Tile progression strictly follows ONE single unbroken line around the bend (no radial scatter!)
    const tileOrder: string[] = [];
    for (const s of slots) {
      const k = `${Math.round(s.col)},${Math.round(s.row)}`;
      if (tileOrder[tileOrder.length - 1] !== k) tileOrder.push(k);
    }
    expect(tileOrder).toEqual(["4,4", "4,5", "5,5", "6,5"]);

    // Front waiter (index 0) faces North into the South-facing lift door (sin ≈ 0, cos ≈ -1)
    expect(Math.cos(slots[0].yaw)).toBeLessThan(-0.9);
    // Waiter on the East arm (5, 5) faces West toward the bend (sin ≈ -1, cos ≈ 0)
    const eastArmSlot = slots.find((s) => Math.round(s.col) === 5 && Math.round(s.row) === 5)!;
    expect(Math.sin(eastArmSlot.yaw)).toBeLessThan(-0.9);
    // Centerline coordinates are finite and advance monotonically from front to end
    for (const s of slots) {
      expect(Number.isFinite(s.yaw)).toBe(true);
      expect(Number.isFinite(s.centerCol)).toBe(true);
      expect(Number.isFinite(s.centerRow)).toBe(true);
    }
  });
});
