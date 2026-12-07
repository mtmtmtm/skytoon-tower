import {
  B1_CAR_IN_ROW,
  createInitialContracts,
  createInitialVipInspection,
  getRotatedDimensions,
  ROOM_DEFS,
} from "../constants";
import { assignLiftBanks, computeCarRoadPath, updateRoomConnectivity } from "../pathfinding";
import {
  makeLiftShaft,
  makeRoom,
  type PresetTowerState,
} from "../presets";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  makePerson,
  nextEntityId,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "../simulation";
import type { LiftShaft, RoomInstance, RoomType } from "../types";

/**
 * Iconic 10-floor Taipei 101 Financial & Sky Complex (Grok 4.7).
 * 12×10 plot (cols 0–11, rows 0–9), basement B2–B1 plus 0F–9F.
 * U-shaped stairs, the B2 car ramp, and the 1F cinema keep the floor above clear.
 * Every 1×1 car park touches a road from Car Park IN (col 0, row 5) through to OUT (col 0, row 6).
 */
const PLOT = { minCol: 0, maxCol: 11, minRow: 0, maxRow: 9 } as const;
const LIFT_SHAFTS: Array<{ type: LiftShaft["type"]; col: number; row: number }> = [
  { type: "standard", col: 4, row: 3 },
  { type: "standard", col: 5, row: 3 },
  { type: "express", col: 7, row: 3 },
  { type: "express", col: 8, row: 3 },
  { type: "service", col: 10, row: 3 },
  { type: "service", col: 11, row: 3 },
];

function cellKey(floor: number, col: number, row: number): string {
  return `${floor}:${col}:${row}`;
}

function footprintHeight(type: RoomType): number {
  if (type === "stairs" || type === "car_ramp") return 2;
  return ROOM_DEFS[type].heightFloors ?? 1;
}

export function createTaipei101TowerState(): PresetTowerState {
  const occupied = new Set<string>();
  const rooms: RoomInstance[] = [];

  const claim = (floor: number, col: number, row: number, width: number, depth: number, height: number) => {
    for (let df = 0; df < height; df++) {
      for (let c = col; c < col + width; c++) {
        for (let r = row; r < row + depth; r++) occupied.add(cellKey(floor + df, c, r));
      }
    }
  };

  const blocked = (floor: number, col: number, row: number, width: number, depth: number, height: number) => {
    for (let df = 0; df < height; df++) {
      for (let c = col; c < col + width; c++) {
        for (let r = row; r < row + depth; r++) {
          if (occupied.has(cellKey(floor + df, c, r))) return true;
        }
      }
    }
    return false;
  };

  const place = (
    type: RoomType,
    floor: number,
    col: number,
    row: number,
    rotation: 0 | 1 | 2 | 3 = 0,
    variant?: number,
  ): RoomInstance => {
    const { width, depth } = getRotatedDimensions(ROOM_DEFS[type], rotation);
    const height = footprintHeight(type);
    if (
      col < PLOT.minCol ||
      row < PLOT.minRow ||
      col + width - 1 > PLOT.maxCol ||
      row + depth - 1 > PLOT.maxRow
    ) {
      throw new Error(`Taipei 101 ${type} at ${floor}:${col},${row} leaves the 12×10 plot`);
    }
    if (blocked(floor, col, row, width, depth, height)) {
      throw new Error(`Taipei 101 overlap: ${type} at ${floor}:${col},${row} (${width}×${depth})`);
    }
    claim(floor, col, row, width, depth, height);
    const room = makeRoom(type, floor, col, row, rotation);
    if (variant !== undefined) room.variant = variant % 4;
    rooms.push(room);
    return room;
  };

  let lifts: LiftShaft[] = LIFT_SHAFTS.map((spec) => {
    // Cols 8..11 on B2–B1 hold the 4×10×2 MRT Red Line Subway Station, so eastern shafts start at 0F!
    const minFloor = spec.col >= 8 ? 0 : -2;
    const shaft = makeLiftShaft(spec.type, spec.col, spec.row, minFloor, 9);
    shaft.doorFacing = "s";
    for (let floor = minFloor; floor <= 9; floor++) claim(floor, spec.col, spec.row, 1, 1, 1);
    return shaft;
  });

  // B2–B1 MRT Red Line 4×10×2 Subway Station (East Wing), security, and the east-facing ramp up to B1 (5, 5).
  place("metro", -2, 8, 0);
  place("security", -2, 0, 0);
  place("security", -2, 2, 0);
  place("car_ramp", -2, 3, 5, 0);

  // B1 security. The ramp and the B2 stair keep (6,5) and (3–4,5) open.
  place("security", -1, 0, 0);
  place("security", -1, 2, 0);

  // U-shaped stairs: even floors col 6, odd floors col 1, always facing the row-4 spine.
  for (let floor = -2; floor <= 8; floor++) {
    place("stairs", floor, (floor & 1) === 0 ? 6 : 1, 5, 2);
  }

  // 1×1 bays on the row below the basement roads (cols 0..7 clear of East Subway Station).
  for (const floor of [-2, -1]) {
    for (const col of [0, 2, 4, 6]) place("carpark", floor, col, 7);
  }

  // 0F Grand Atrium: boutiques, Din Tai Fung-inspired food hall, garden plaza.
  place("mall", 0, 0, 0);
  place("mall", 0, 3, 0);
  place("foodcourt", 0, 8, 0, 0, 0);
  place("foodcourt", 0, 10, 0, 0, 1);
  place("mall", 0, 0, 7);
  for (const col of [2, 3, 4, 7, 8, 9]) place("garden", 0, col, 6);

  // 1F–2F 101 Mall. Cinema is 3×2×2 on 1F; 2F stays void directly above it.
  place("cinema", 1, 0, 6);
  place("mall", 1, 0, 0);
  place("mall", 1, 3, 0);
  place("foodcourt", 1, 6, 0, 0, 2);
  place("foodcourt", 1, 9, 0, 0, 3);
  place("mall", 1, 8, 7);
  place("toilet", 1, 4, 6);
  for (const col of [7, 11]) place("garden", 1, col, 6);
  place("garden", 1, 11, 7);

  place("mall", 2, 0, 0);
  place("mall", 2, 3, 0);
  place("mall", 2, 6, 0);
  place("foodcourt", 2, 9, 0, 0, 0);
  place("mall", 2, 4, 7);
  place("foodcourt", 2, 9, 7, 0, 1);
  place("toilet", 2, 10, 6);
  for (const col of [7, 8]) place("garden", 2, col, 6);

  // 3F–4F financial offices on the outer glass, plus tower services.
  for (const floor of [3, 4]) {
    place("commercial", floor, 0, 0);
    place("commercial", floor, 9, 0);
    place("commercial", floor, 0, 7);
    place("commercial", floor, 9, 7);
    place("medical", floor, 4, 0);
    place("security", floor, 6, 0);
    place("toilet", floor, 4, 6);
    place("hotel_counter", floor, 7, 6);
    place("housekeeping", floor, 10, 6);
  }

  // 5F Express Sky Lobby.
  place("conference", 5, 0, 7);
  place("gym", 5, 4, 7);
  for (const col of [7, 8, 9, 10, 11]) place("garden", 5, col, 7);
  place("garden", 5, 8, 8);
  place("garden", 5, 11, 8);

  // 6F–8F HQ offices, scenic condos (variants 0–3), and executive suites.
  const condos: Array<[number, number, number, number]> = [
    [6, 0, 7, 0],
    [7, 0, 7, 1],
    [7, 9, 7, 2],
    [8, 0, 7, 3],
  ];
  for (const [floor, col, row, variant] of condos) {
    place("residential", floor, col, row, 0, variant);
  }
  place("hotel", 6, 10, 7);
  place("hotel", 7, 4, 7);
  place("hotel", 8, 4, 7);
  place("hotel", 8, 10, 7);
  for (const floor of [6, 7, 8]) {
    place("commercial", floor, 0, 0);
    place("commercial", floor, 9, 0);
  }

  // 9F Observatory Crown.
  place("cathedral", 9, 0, 0);
  place("hotel_restaurant", 9, 0, 6);
  place("helipad", 9, 8, 6);
  for (const col of [4, 5, 7, 11]) place("garden", 9, col, 6);
  place("garden", 9, 4, 7);
  place("garden", 9, 5, 7);
  place("garden", 9, 11, 7);
  place("garden", 9, 11, 8);

  const bridgeCols = new Set([0, 1, 2, 3, 6, 9]);
  for (let floor = -2; floor <= 9; floor++) {
    for (let col: number = PLOT.minCol; col <= PLOT.maxCol; col++) {
      for (const row of [2, 4, 5, 6] as const) {
        if (occupied.has(cellKey(floor, col, row))) continue;
        // Service rooms on 3F–4F pinch col 6 off the stair, so leave that tile open.
        if ((floor === 3 || floor === 4) && col === 6 && row === 6) continue;
        if (floor < 0 && row >= B1_CAR_IN_ROW) place("road", floor, col, row);
        else if ((floor === 0 || floor === 5) && (row === 4 || row === 5)) place("lobby", floor, col, row);
        else place("corridor", floor, col, row);
      }
      if (bridgeCols.has(col) && !occupied.has(cellKey(floor, col, 3))) {
        if (floor === 0 || floor === 5) place("lobby", floor, col, 3);
        else place("corridor", floor, col, 3);
      }
    }
  }

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  lifts = assignLiftBanks(lifts);
  const connectedRooms = updateRoomConnectivity(rooms, lifts, { ...PLOT });

  const lobby =
    connectedRooms
      .filter((r) => r.floor === 0 && r.type === "lobby" && r.connected)
      .sort((a, b) => b.row - a.row || Math.abs(a.col - 5) - Math.abs(b.col - 5))[0] ?? null;

  const destinations = connectedRooms.filter(
    (r) =>
      r.connected &&
      (r.type === "commercial" ||
        r.type === "residential" ||
        r.type === "mall" ||
        r.type === "foodcourt"),
  );

  const people = [];
  if (lobby && destinations.length > 0) {
    for (let i = 0; i < 26; i++) {
      const dest = destinations[i % destinations.length];
      const role =
        dest.type === "commercial" ? "worker" : dest.type === "residential" ? "resident" : "shopper";
      const person = makePerson(role, lobby, dest, connectedRooms, lifts);
      if (person) people.push(person);
    }
    for (let i = 0; i < 2; i++) {
      const guard = makePerson(
        "security_guard",
        lobby,
        destinations[i % destinations.length],
        connectedRooms,
        lifts,
      );
      if (guard) people.push(guard);
      const cleaner = makePerson(
        "cleaner",
        lobby,
        destinations[(destinations.length - 1 - i) % destinations.length],
        connectedRooms,
        lifts,
      );
      if (cleaner) people.push(cleaner);
    }
  }

  const cars = [];
  const palette = ["#f59e0b", "#2563eb", "#e11d48"];
  const styles = ["sedan", "hatch", "taxi"] as const;
  const bays = connectedRooms.filter((r) => r.type === "carpark" && r.connected);
  for (let i = 0; i < Math.min(3, bays.length); i++) {
    const bay = bays[i];
    const pos = getCarParkingSlotPos(bay, 0);
    const progress = 0.04 + i * 0.2;
    cars.push({
      id: nextEntityId("car"),
      color: palette[i],
      style: styles[i],
      state: "arriving" as const,
      x: STREET_START_X + (RAMP_X - STREET_START_X) * progress,
      y: 0,
      z: STREET_IN_Z,
      rotationY: Math.PI,
      parkedRoomId: bay.id,
      parkedFloor: bay.floor,
      parkedCol: pos.col,
      parkedRow: pos.row,
      slotIndex: 0,
      ownerPersonId: null,
      progress,
      roadPath: computeCarRoadPath(bay, connectedRooms, { ...PLOT }) ?? undefined,
    });
  }

  const metrics = computeMetrics(connectedRooms, lifts, people, cars, undefined, 8 * 60, 1, 5);
  return {
    funds: 190000,
    day: 1,
    timeMinutes: 8 * 60,
    stars: 5,
    sandboxMode: false,
    plotBounds: { ...PLOT },
    rooms: connectedRooms,
    lifts,
    people,
    cars,
    metrics,
    telemetryHistory: [
      {
        timeMinutes: 8 * 60,
        avgWaitSec: metrics.avgLiftWaitSec,
        throughput: metrics.throughputPaxPerMin,
        waitingCount: 0,
        powerPct: metrics.powerSatisfaction,
      },
    ],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [
      createNotification(
        "info",
        "Welcome to Taipei 101 — ride from the Grand Atrium through the 101 Mall (Din Tai Fung upstairs!) to the Observatory Crown.",
        "歡迎來到台北 101！從迎賓中庭經過 101 購物中心（樓上是鼎泰豐風味美食）直達觀景冠頂。",
      ),
    ],
  };
}
