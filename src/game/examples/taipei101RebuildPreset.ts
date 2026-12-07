import {
  B1_CAR_IN_ROW,
  createInitialContracts,
  createInitialVipInspection,
  getRotatedDimensions,
  ROOM_DEFS,
} from "../constants";
import { assignLiftBanks, computeCarRoadPath, updateRoomConnectivity } from "../pathfinding";
import { makeLiftShaft, makeRoom, type PresetTowerState } from "../presets";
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
import type { CarAgent, LiftShaft, PersonAgent, PlotBounds, RoomInstance, RoomType } from "../types";

/**
 * Iconic Real-Life Landmark — Taipei 101 (Gemini · 22 Levels: B2–19F).
 * - Sculptural Bamboo-Pagoda Silhouette: wide 5-story Taipei 101 Mall Podium (0F–4F) with a
 *   4-story hollow Mall Atrium overlooking a Ground Floor 6×2 Live Performing Stage, rising into
 *   rhythmic pinched-waist bamboo pagoda tiers (5F–16F) and a slender tapered Observatory Crown (17F–19F)!
 * - B2–B1 houses the full 4×10×2 Taipei 101 MRT Red Line Subway Station + drivable underground parking.
 */
export function createTaipei101TowerState(): PresetTowerState {
  const plotBounds: PlotBounds = { minCol: 0, maxCol: 13, minRow: 0, maxRow: 9 };
  const rooms: RoomInstance[] = [];
  const occupied = new Set<string>();
  const key = (f: number, c: number, r: number) => `${f}:${c}:${r}`;

  const rawLifts: LiftShaft[] = [
    makeLiftShaft("standard", 5, 3, -2, 19),
    makeLiftShaft("standard", 6, 3, -2, 19),
    makeLiftShaft("express", 7, 3, -2, 19),
    makeLiftShaft("express", 8, 3, -2, 19),
    makeLiftShaft("service", 9, 3, 0, 19), // Starts at 0F so cols 10..13 on B2–B1 hold the 4×10×2 MRT!
  ];
  for (const l of rawLifts) {
    l.doorFacing = "s";
    l.autoSchedule = true;
    for (let f = l.minFloor; f <= l.maxFloor; f++) {
      occupied.add(key(f, l.col, l.row));
    }
  }
  const lifts = assignLiftBanks(rawLifts);

  const place = (
    type: RoomType,
    floor: number,
    col: number,
    row: number,
    rotation: 0 | 1 | 2 | 3 = 0,
    variant = 0,
  ) => {
    const def = ROOM_DEFS[type];
    const { width, depth } = getRotatedDimensions(def, rotation);
    const height =
      (def.heightFloors ?? 1) >= 2 || type === "stairs" || type === "car_ramp" ? 2 : 1;
    for (let df = 0; df < height; df++) {
      for (let dc = 0; dc < width; dc++) {
        for (let dr = 0; dr < depth; dr++) {
          const c = col + dc;
          const r = row + dr;
          if (
            c < plotBounds.minCol ||
            c > plotBounds.maxCol ||
            r < plotBounds.minRow ||
            r > plotBounds.maxRow
          ) {
            throw new Error(`Taipei 101 out of bounds: ${type} at ${floor}:${c},${r}`);
          }
          if (occupied.has(key(floor + df, c, r))) {
            throw new Error(`Taipei 101 overlap: ${type} at ${floor + df}:${c},${r}`);
          }
        }
      }
    }
    for (let df = 0; df < height; df++) {
      for (let dc = 0; dc < width; dc++) {
        for (let dr = 0; dr < depth; dr++) {
          occupied.add(key(floor + df, col + dc, row + dr));
        }
      }
    }
    const room = makeRoom(type, floor, col, row, rotation);
    room.variant = ((variant % 4) + 4) % 4;
    rooms.push(room);
    return room;
  };

  const tryWalk = (type: "corridor" | "lobby" | "road", floor: number, col: number, row: number) => {
    if (!occupied.has(key(floor, col, row))) {
      place(type, floor, col, row);
    }
  };

  // ==================== B2–B1: 4×10×2 MRT Red Line Subway Station & Underground Car Park ====================
  place("metro", -2, 10, 0); // Cols 10..13, rows 0..9 across B2 Platform + B1 Concourse!
  place("car_ramp", -2, 6, 5, 0); // East climb: B2 (5,5) -> B1 (8,5); keeps B1 (6..7,5) open
  place("security", -2, 0, 2);
  place("security", -1, 0, 2);
  place("toilet", -1, 2, 3);
  for (let c = 0; c <= 9; c++) {
    tryWalk("corridor", -2, c, 4);
    tryWalk("corridor", -1, c, 4);
    tryWalk("road", -2, c, B1_CAR_IN_ROW);
    tryWalk("road", -1, c, B1_CAR_IN_ROW);
    tryWalk("road", -2, c, 6);
    tryWalk("road", -1, c, 6);
  }
  for (const f of [-2, -1]) {
    for (const c of [0, 2, 4, 6, 8]) {
      place("carpark", f, c, 7);
    }
  }

  // ==================== 0F–4F: Wide 5-Story Taipei 101 Luxury Mall Podium + 4-Story Atrium & 6×2 Stage ====================
  // 0F Grand Plaza: South Main Entrance (cols 6..7 -> row 9) + 6×2 Live Concert Stage (cols 0..5, rows 6..7)!
  for (let c = 0; c <= 13; c++) tryWalk("lobby", 0, c, 4);
  for (const c of [0, 1, 2, 3, 4, 10, 11, 12, 13]) tryWalk("lobby", 0, c, 3);
  for (let r = 5; r <= 9; r++) {
    tryWalk("lobby", 0, 6, r);
    tryWalk("lobby", 0, 7, r);
  }
  for (let c = 0; c <= 13; c++) tryWalk("lobby", 0, c, 5);
  place("stage", 0, 0, 6, 0, 0); // 6×2 Live Show Stage directly beneath the 4-story mall atrium!
  place("mall", 0, 0, 1, 0, 0);
  place("hotel_counter", 0, 3, 2);
  place("mall", 0, 10, 1, 0, 1);
  place("stairs", 0, 13, 2, 0, 0); // Grand Mall Stairwell connecting 0F -> 1F East Atrium Wing
  place("foodcourt", 0, 8, 6, 0, 1); // Din Tai Fung Gourmet Hall
  place("foodcourt", 0, 11, 6, 0, 2);
  for (const c of [0, 1, 2, 3, 4, 5, 8, 9, 10, 11]) {
    place("garden", 0, c, 8);
  }

  // 1F–4F: Soaring 4-story hollow Mall Atrium (cols 1..4, rows 6..7) looking straight down onto the 0F Stage!
  place("cinema", 1, 10, 1, 0, 0); // 3×2×2 Sky Cinema on 1F–2F
  for (let f = 1; f <= 4; f++) {
    for (let c = 0; c <= 13; c++) {
      tryWalk("corridor", f, c, 4);
      tryWalk("corridor", f, c, 5);
    }
    for (const c of [0, 1, 2, 3, 4, 10, 11, 12, 13]) {
      tryWalk("corridor", f, c, 3);
    }
    // Atrium viewing balcony ring around cols 1..4, rows 6..7
    for (let c = 1; c <= 4; c++) {
      place("atrium", f, c, 6);
      place("atrium", f, c, 7);
    }
    for (let r = 6; r <= 8; r++) {
      tryWalk("corridor", f, 0, r);
      tryWalk("corridor", f, 5, r);
    }
    for (let c = 1; c <= 4; c++) tryWalk("corridor", f, c, 8);
    // Shops, Food Halls, Arcade & Amenities flanking the atrium
    if (!occupied.has(key(f, 0, 1))) place("mall", f, 0, 1, 0, f);
    if (!occupied.has(key(f, 3, 2))) place("toilet", f, 3, 2);
    if (f >= 3) place("mall", f, 10, 1, 0, f + 1);
    place(f % 2 === 1 ? "mall" : "foodcourt", f, 6, 6, 0, f);
    place(f === 2 ? "arcade" : f === 4 ? "kid_center" : "foodcourt", f, 9, 6, 0, f + 2);
    if (f === 1 || f === 3) place("garden", f, 12, 6);
  }

  // ==================== 5F: Observatory Ticket Sky Lobby + Lush Podium Rooftop Terraces ====================
  for (let c = 1; c <= 11; c++) tryWalk("lobby", 5, c, 4);
  for (const c of [2, 3, 4]) tryWalk("lobby", 5, c, 3);
  place("conference", 5, 2, 1);
  place("gym", 5, 2, 5, 2); // Faces north onto 5F Sky Lobby!
  place("foodcourt", 5, 5, 5, 2, 2);
  place("mall", 5, 8, 5, 2, 3);
  // Continuous walkable podium rooftop garden terrace loop wrapping around the West & East edges to Row 7!
  for (const r of [5, 6, 7]) {
    place("garden", 5, 1, r);
    place("garden", 5, 11, r);
  }
  for (const c of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    if (!occupied.has(key(5, c, 7))) place("garden", 5, c, 7);
  }

  // ==================== 6F–16F: Rhythmic Stepped Bamboo-Pagoda Office & Suite Tiers ====================
  // Tier 1 (6F–8F): Wide bamboo box (cols 2..11, rows 1..6)
  for (let f = 6; f <= 8; f++) {
    for (let c = 2; c <= 11; c++) tryWalk("corridor", f, c, 4);
    for (const c of [2, 3, 4]) tryWalk("corridor", f, c, 3);
    place("commercial", f, 2, 1, 0, f);
    place("commercial", f, 2, 5, 0, f + 1);
    place("commercial", f, 5, 5, 0, f + 2);
    place("commercial", f, 8, 5, 0, f + 3);
    if (f === 8) {
      place("housekeeping", f, 10, 3);
    } else {
      place(f === 6 ? "security" : "medical", f, 10, 2);
    }
  }

  // Notch 1 (9F): Pinched Bamboo Node Setback (cols 4..10, rows 2..6)!
  for (let c = 4; c <= 10; c++) tryWalk("corridor", 9, c, 4);
  place("commercial", 9, 4, 5, 0, 1);
  place("commercial", 9, 7, 5, 0, 2);
  place("garden", 9, 4, 3);
  place("garden", 9, 10, 3);

  // Tier 2 (10F–12F): Flared Mid Pagoda Tier + 10F Express Sky Lobby (cols 3..11, rows 1..6)
  for (let f = 10; f <= 12; f++) {
    const walkType = f === 10 ? "lobby" : "corridor";
    for (let c = 3; c <= 11; c++) tryWalk(walkType, f, c, 4);
    place("commercial", f, 3, 5, 0, f);
    place("commercial", f, 6, 5, 0, f + 1);
    place(f === 10 ? "conference" : "hotel", f, 9, 5, 0, f + 2);
    if (f === 11) place("toilet", f, 3, 3);
    if (f === 12) place("hotel_single", f, 3, 3);
    place("garden", f, 10, 3);
  }

  // Notch 2 (13F): Second Pinched Bamboo Node Setback (cols 4..10, rows 2..6)!
  for (let c = 4; c <= 10; c++) tryWalk("corridor", 13, c, 4);
  place("hotel", 13, 4, 5, 0, 0);
  place("commercial", 13, 7, 5, 0, 3);
  place("garden", 13, 4, 3);
  place("garden", 13, 10, 3);

  // Tier 3 (14F–16F): Upper Pagoda Tier + 15F Express Sky Lobby (cols 3..10, rows 2..6)
  for (let f = 14; f <= 16; f++) {
    const walkType = f === 15 ? "lobby" : "corridor";
    for (let c = 3; c <= 10; c++) tryWalk(walkType, f, c, 4);
    place("commercial", f, 3, 5, 0, f);
    place(f === 15 ? "hotel_restaurant" : "residential", f, 6, 5, 0, f + 1);
    place("hotel_single", f, 3, 3, 0, f);
    place("garden", f, 10, 5);
  }

  // ==================== 17F–19F: Tapered Observatory Crown & Tuned Mass Damper Gallery ====================
  // 17F (cols 4..10): Tuned Mass Damper Museum + Sky Dining
  for (let c = 4; c <= 10; c++) tryWalk("corridor", 17, c, 4);
  place("museum", 17, 4, 5, 0, 0);
  place("hotel_restaurant", 17, 7, 5, 0, 3);
  place("garden", 17, 4, 3);
  place("garden", 17, 10, 3);

  // 18F (cols 4..9): 89F Indoor Observatory Lounge + Outdoor Sky Deck
  for (let c = 4; c <= 9; c++) tryWalk("lobby", 18, c, 4);
  place("hotel_restaurant", 18, 4, 5, 0, 1);
  place("gym", 18, 7, 5, 0, 0);
  place("garden", 18, 4, 3);

  // 19F (cols 5..9): Slender Taipei 101 Pinnacle Crown (91F Outdoor Observatory + Sky Sanctuary!)
  for (let c = 5; c <= 9; c++) tryWalk("lobby", 19, c, 4);
  place("cathedral", 19, 5, 5, 0, 0);
  place("garden", 19, 9, 5);

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") {
      ramp.facing = "e";
    }
  }
  const connectedRooms = updateRoomConnectivity(rooms, lifts, plotBounds);

  const lobby =
    connectedRooms
      .filter((r) => r.floor === 0 && r.type === "lobby" && r.connected)
      .sort((a, b) => b.row - a.row || Math.abs(a.col - 6) - Math.abs(b.col - 6))[0] ??
    connectedRooms.find((r) => r.floor === 0 && r.connected)!;

  const destinations = connectedRooms.filter(
    (r) =>
      r.connected &&
      ["commercial", "mall", "foodcourt", "stage", "museum", "residential", "hotel_restaurant"].includes(r.type),
  );
  const people: PersonAgent[] = [];
  for (let i = 0; i < 36 && destinations.length; i++) {
    const dest = destinations[i % destinations.length];
    const role =
      dest.type === "commercial"
        ? "worker"
        : dest.type === "residential"
          ? "resident"
          : "shopper";
    const p = makePerson(role, lobby, dest, connectedRooms, lifts);
    if (p) people.push(p);
  }
  const secStation = connectedRooms.find((r) => r.type === "security" && r.connected) ?? lobby;
  for (let i = 0; i < 2; i++) {
    const guard = makePerson("security_guard", secStation, destinations[i % destinations.length] ?? lobby, connectedRooms, lifts);
    if (guard) people.push(guard);
    const cleaner = makePerson("cleaner", lobby, destinations[(i + 2) % destinations.length] ?? lobby, connectedRooms, lifts);
    if (cleaner) people.push(cleaner);
  }

  const cars: CarAgent[] = [];
  const carColors = ["#38bdf8", "#f59e0b", "#10b981"];
  for (const bay of connectedRooms.filter((r) => r.type === "carpark" && r.connected).slice(0, 3)) {
    const roadPath = computeCarRoadPath(bay, connectedRooms, plotBounds);
    if (!roadPath) continue;
    const pos = getCarParkingSlotPos(bay, 0);
    const progress = 0.06 + cars.length * 0.22;
    cars.push({
      id: nextEntityId("car"),
      color: carColors[cars.length % carColors.length],
      style: cars.length === 1 ? "taxi" : "sedan",
      state: "arriving",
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
      roadPath,
    });
  }

  const metrics = computeMetrics(connectedRooms, lifts, people, cars, undefined, 9 * 60, 1, 5);
  return {
    funds: 260000,
    day: 1,
    timeMinutes: 9 * 60,
    stars: 5,
    sandboxMode: false,
    plotBounds,
    rooms: connectedRooms,
    lifts,
    people,
    cars,
    metrics,
    telemetryHistory: [
      {
        timeMinutes: 9 * 60,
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
        "star",
        "Welcome to Taipei 101 (22 Levels)! Explore the 4-story Mall Atrium, Live Stage, Bamboo-Pagoda Tiers & 91F Observatory.",
        "歡迎來到台北 101（22 層竹節高塔）！探索 4 層挑空商場中庭、演藝舞台、竹節商辦與高空觀景台。",
      ),
    ],
  };
}
